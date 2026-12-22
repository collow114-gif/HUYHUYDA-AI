import fs from 'fs';
import path from 'path';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
  normalizeMessageContent,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { askAI } from './ai.js';
import { startWeb } from './web.js';

// Use the Railway volume when one is attached, so the session survives redeploys.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const AUTH_DIR = volume ? path.join(volume, 'auth_info') : './auth_info';

const PHONE_NUMBER = (process.env.PHONE_NUMBER || '252625824551').replace(/\D/g, '');

const web = startWeb(volume || '.', process.env.PORT || 3000, PHONE_NUMBER);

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
    // 'append' is old history synced after linking; only answer new messages.
    if (type !== 'notify') return;

    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      // Private chats and groups; status updates and channels are skipped.
      const isChat = ['@s.whatsapp.net', '@lid', '@g.us'].some((end) => jid.endsWith(end));
      if (!msg.message || msg.key.fromMe || !isChat) continue;

      // Disappearing and view-once messages wrap the text one level deeper.
      const content = normalizeMessageContent(msg.message);
      const text = content?.conversation || content?.extendedTextMessage?.text || '';
      if (!text) continue;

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
