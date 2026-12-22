import fs from 'fs';
import path from 'path';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
  normalizeMessageContent,
  jidNormalizedUser,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { askAI } from './ai.js';
import { startWeb } from './web.js';
import { createTeam } from './team.js';

// Use the Railway volume when one is attached, so the session survives redeploys.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const AUTH_DIR = volume ? path.join(volume, 'auth_info') : './auth_info';

const PHONE_NUMBER = (process.env.PHONE_NUMBER || '252625824551').replace(/\D/g, '');

const web = startWeb(volume || '.', process.env.PORT || 3000, PHONE_NUMBER);

const team = createTeam(volume || '.');
let current; // the live socket, for reminders

setInterval(() => {
  if (!web.connected) return;
  team.remind({
    send: (jid, message) => current.sendMessage(jid, message),
    membersOf: async (jid) => (await current.groupMetadata(jid)).participants,
    groupsOf: async () => Object.keys(await current.groupFetchAllParticipating()),
  });
}, 60_000);

async function handleCommand(sock, msg, jid, content, text) {
  const members = (await sock.groupMetadata(jid)).participants;
  const sender = [msg.key.participant, msg.key.participantAlt].filter(Boolean).map(jidNormalizedUser);
  const isAdmin =
    msg.key.fromMe ||
    members.some((m) => m.admin && [m.id, m.lid, m.phoneNumber].some((id) => sender.includes(id)));
  const mentioned = content.extendedTextMessage?.contextInfo?.mentionedJid || [];
  await sock.sendMessage(jid, team.command({ jid, text, isAdmin, members, mentioned }));
}

// The AI speaks only when tagged, replied to, or sent with @bot.
function isForBot(sock, content, text = '') {
  const context = content.extendedTextMessage?.contextInfo;
  const mine = [sock.user?.id, sock.user?.lid].filter(Boolean).map(jidNormalizedUser);
  const taggedInWhatsApp = [...(context?.mentionedJid || []), context?.participant]
    .filter(Boolean)
    .some((id) => mine.includes(jidNormalizedUser(id)));
  return taggedInWhatsApp || /(^|\s)@bot\b/i.test(text);
}

async function startBot() {
  let auth = await useMultiFileAuthState(AUTH_DIR);

  // A pairing that was never finished leaves credentials WhatsApp rejects.
  if (!auth.state.creds.account) {
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    auth = await useMultiFileAuthState(AUTH_DIR);
  }
  const { state, saveCreds } = auth;

  // The version bundled with Baileys is outdated and WhatsApp refuses it (405).
  const { version } = await fetchLatestWaWebVersion();

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'warn' }),
  });

  current = sock;
  sock.ev.on('creds.update', saveCreds);

  // A code dies with its connection, so ask on a fresh one to get the full time.
  web.restart = () => sock.end(new Error('new pairing code requested'));

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr, isNewLogin }) => {
    if (isNewLogin) console.log('WhatsApp accepted the link');
    if (qr) web.qr = qr;

    if (qr && web.wantCode && !state.creds.account) {
      web.wantCode = false;
      try {
        web.code = await sock.requestPairingCode(PHONE_NUMBER);
      } catch (err) {
        web.error = err.message;
        console.error('Pairing error:', err.message);
      }
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', code, lastDisconnect?.error?.message);
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      }
      web.qr = null;
      web.code = null;
      web.connected = false;
      const delay = code === DisconnectReason.restartRequired ? 1000 : 5000;
      setTimeout(start, delay);
    } else if (connection === 'open') {
      web.qr = null;
      web.code = null;
      web.wantCode = false;
      web.connected = true;
      console.log('HUYHUYDA-AI connected to WhatsApp');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // Logged without text or phone numbers, to show why a message got no reply.
    for (const msg of messages) {
      console.log(
        'Message event:', type,
        'chat:', msg.key.remoteJid?.split('@')[1],
        'fromMe:', Boolean(msg.key.fromMe),
        'content:', Object.keys(msg.message || {}).join(',') || `none (stub ${msg.messageStubType})`,
      );
    }
    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      // Private chats and groups; status updates and channels are skipped.
      const isChat = ['@s.whatsapp.net', '@lid', '@g.us'].some((end) => jid.endsWith(end));
      if (!msg.message || !isChat) continue;

      // Disappearing and view-once messages wrap the text one level deeper.
      const content = normalizeMessageContent(msg.message);
      const text = content?.conversation || content?.extendedTextMessage?.text || '';
      if (!text) continue;

      const isGroup = jid.endsWith('@g.us');
      // 'append' is old history, except what the owner just typed on the linked phone.
      const fresh = Date.now() / 1000 - Number(msg.messageTimestamp) < 120;
      if (isGroup && text.startsWith('!') && (type === 'notify' || (msg.key.fromMe && fresh))) {
        try {
          await handleCommand(sock, msg, jid, content, text);
        } catch (err) {
          console.error('Command error:', err.message);
        }
        continue;
      }

      if (type !== 'notify' || msg.key.fromMe) continue;
      if (!isForBot(sock, content, text)) continue;

      try {
        await sock.sendMessage(jid, { text: await askAI(jid, text) });
        console.log('Reply sent');
      } catch (err) {
        // A failed reply must not crash the bot.
        console.error('Reply error:', err.message);
      }
    }
  });
}

function start() {
  startBot().catch((err) => {
    console.error('Start error:', err);
    setTimeout(start, 5000);
  });
}

start();
