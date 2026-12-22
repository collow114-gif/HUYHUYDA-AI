import fs from 'fs';
import http from 'http';
import path from 'path';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import { askAI } from './ai.js';

const PHONE_NUMBER = process.env.PHONE_NUMBER || '252625824551';
// Use the Railway volume when one is attached, so the session survives redeploys.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const AUTH_DIR = volume ? path.join(volume, 'auth_info') : './auth_info';

// WhatsApp blocks a number that asks for too many pairing codes.
const MAX_CODES = 3;
const PAUSE_MS = 60 * 60 * 1000;
let codesSent = 0;
let pauseUntil = 0;

function pausePairing(reason) {
  codesSent = 0;
  pauseUntil = Date.now() + PAUSE_MS;
  console.log(
    `${reason}. No new pairing code until ${new Date(pauseUntil).toISOString()}`,
  );
}

const port = process.env.PORT || 3000;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('HUYHUYDA-AI running');
  })
  .listen(port, () => {
    console.log(`HTTP server listening on port ${port}`);
  });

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

  let codeRequested = false;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr, isNewLogin }) => {
    if (isNewLogin) console.log('WhatsApp accepted the pairing code');

    // `qr` means WhatsApp accepted the connection and is waiting to be linked.
    if (qr && !state.creds.account && !codeRequested) {
      codeRequested = true;
      try {
        const code = await sock.requestPairingCode(PHONE_NUMBER);
        console.log('PAIRING_CODE:', code);
        codesSent += 1;
      } catch (err) {
        console.error('Pairing error:', err.message);
        if (err.message === 'rate-overlimit') {
          pausePairing('WhatsApp rate limit reached');
          sock.end(err);
        }
      }
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', code, lastDisconnect?.error?.message);
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      }
      let delay = code === DisconnectReason.restartRequired ? 1000 : 5000;
      if (!state.creds.account) {
        if (codesSent >= MAX_CODES) pausePairing(`${MAX_CODES} codes went unused`);
        delay = Math.max(delay, pauseUntil - Date.now());
      }
      setTimeout(start, delay);
    } else if (connection === 'open') {
      codesSent = 0;
      console.log('HUYHUYDA-AI connected to WhatsApp');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    // 'append' is old history synced after linking; only answer new messages.
    if (type !== 'notify') return;

    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      if (!msg.message || msg.key.fromMe || jid === 'status@broadcast') continue;

      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        '';
      if (!text) continue;

      try {
        const answer = await askAI(text);
        await sock.sendMessage(
          jid,
          { text: `HUYHUYDA-AI: ${answer}` },
          { quoted: msg },
        );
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
