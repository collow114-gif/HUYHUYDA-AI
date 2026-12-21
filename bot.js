const http = require('http');
const qrcode = require('qrcode-terminal');
const { Client, LocalAuth } = require('whatsapp-web.js');
const { GoogleGenAI } = require('@google/genai');

const PORT = process.env.PORT || 10000;

http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('HUYHUYDA-AI LIVE');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('GEMINI_API_KEY ma maqna');
}

const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-zygote'
    ]
  }
});

client.on('qr', (qr) => {
  console.log('QR CODE (scan garey WhatsApp):');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  console.log('HUYHUYDA-AI WhatsApp client is ready!');
});

client.on('auth_failure', (msg) => {
  console.error('Auth failure:', msg);
});

client.on('disconnected', (reason) => {
  console.error('Disconnected:', reason);
});

client.on('message', async (msg) => {
  try {
    if (msg.fromMe || !msg.body) return;
    if (!ai) {
      await msg.reply('Fadlan ku dar GEMINI_API_KEY.');
      return;
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: msg.body
    });

    const replyText = response.text || 'Waan ka xumahay, jawaab lama helin.';
    await msg.reply(replyText);
  } catch (err) {
    console.error('Message error:', err);
  }
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

(async () => {
  try {
    await client.initialize();
  } catch (err) {
    console.error('WhatsApp init failed:', err);
  }
})();
