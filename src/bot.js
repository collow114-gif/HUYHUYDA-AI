import fs from 'fs';
import http from 'http';
import path from 'path';
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestWaWebVersion,
  DisconnectReason,
} from '@whiskeysockets/baileys';
import pino from 'pino';

const PHONE_NUMBER = process.env.PHONE_NUMBER || '252625824551';
// Use the Railway volume when one is attached, so the session survives redeploys.
const volume = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const AUTH_DIR = volume ? path.join(volume, 'auth_info') : './auth_info';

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
      } catch (err) {
        console.error('Pairing error:', err.message);
      }
    }

    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      console.log('Connection closed:', code, lastDisconnect?.error?.message);
      if (code === DisconnectReason.loggedOut) {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      }
      const delay = code === DisconnectReason.restartRequired ? 1000 : 5000;
      setTimeout(start, delay);
    } else if (connection === 'open') {
      console.log('HUYHUYDA-AI connected to WhatsApp');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;

    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      '';
    if (!text) return;

    await sock.sendMessage(msg.key.remoteJid, {
      text: `HUYHUYDA-AI: ${text}`,
    });
  });
}

function start() {
  startBot().catch((err) => {
    console.error('Start error:', err);
    setTimeout(start, 5000);
  });
}

start();
