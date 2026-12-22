import fs from 'fs';
import path from 'path';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { askAI } from './ai.js';
import { startWeb } from './web.js';

// Use the Railway volume when one is attached, so the session survives redeploys.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const AUTH_DIR = volume ? path.join(volume, 'auth_info') : './auth_info';

const web = startWeb(volume || '.', process.env.PORT || 3000);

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

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr, isNewLogin }) => {
    if (isNewLogin) console.log('WhatsApp accepted the QR scan');
    if (qr) web.qr = qr;

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', code, lastDisconnect?.error?.message);
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      }
      web.qr = null;
      web.connected = false;
      const delay = code === DisconnectReason.restartRequired ? 1000 : 5000;
      setTimeout(start, delay);
    } else if (connection === 'open') {
      web.qr = null;
      web.connected = true;
      console.log('HUYHUYDA-AI connected to WhatsApp');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // 'append' is old history synced after linking; only answer new messages.
    if (type !== 'notify') return;

    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      // Private chats and groups; status updates and channels are skipped.
      const isChat = ['@s.whatsapp.net', '@lid', '@g.us'].some((end) => jid.endsWith(end));
      if (!msg.message || msg.key.fromMe || !isChat) continue;

      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        '';
      if (!text) continue;

      try {
        await sock.sendMessage(jid, { text: await askAI(jid, text) });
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
