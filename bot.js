const http = require('http');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { GoogleGenAI } = require('@google/genai');

const PORT = process.env.PORT || 10000;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('HUYHUYDA-AI bot-ku wuu shaqaynayaa!');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server-ku wuxuu ka shaqaynayaa port-ka ${PORT}`);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled Rejection:', err);
});

const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
if (!apiKey) {
  console.error('Fiiro gaar ah: GEMINI_API_KEY kuma jiro Environment Variables-ka Render.');
}

const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;
const ALLOWED_GROUP_ID = '';
const COOLDOWN_MS = 30000;
const lastReplyByGroup = new Map();

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  }
});

client.on('qr', (qr) => {
  qrcode.generate(qr, { small: true });
  console.log('QR CODE TEXT:', qr);
});

client.on('ready', () => {
  console.log('WhatsApp bot-ku waa diyaar!');
});

client.on('message', async (msg) => {
  try {
    if (!ai) return;
    const chat = await msg.getChat();
    if (ALLOWED_GROUP_ID && chat.id._serialized !== ALLOWED_GROUP_ID) return;
    if (msg.fromMe) return;

    const now = Date.now();
    const last = lastReplyByGroup.get(chat.id._serialized) || 0;
    if (now - last < COOLDOWN_MS) return;

    const text = (msg.body || '').trim();
    if (!text) return;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: text
    });

    if (response && response.text) {
      lastReplyByGroup.set(chat.id._serialized, now);
      await msg.reply(response.text);
    }
  } catch (err) {
    console.error('Khalad AI:', err);
  }
});

client.initialize().catch((err) => {
  console.error('Khalad client.initialize():', err);
});
