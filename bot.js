const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const ALLOWED_GROUP_ID = '';
const COOLDOWN_MS = 30000;
const lastReplyByGroup = new Map();

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  }
});

client.on('qr', (qr) => {
  qrcode.generate(qr, { small: true });
  console.log('QR_CODE_TEXT:', qr);
});

client.on('ready', () => {
  console.log('Bot-ku wuu diyaar yahay.');
});

client.on('message', async (msg) => {
  const chat = await msg.getChat();
  if (!chat.isGroup) return;
  if (ALLOWED_GROUP_ID && chat.id._serialized !== ALLOWED_GROUP_ID) return;

  const body = msg.body.trim();
  const isTriggered = body.toLowerCase().startsWith('@bot ') || body.toLowerCase().startsWith('/ai ');
  if (!isTriggered) return;

  const now = Date.now();
  const lastTime = lastReplyByGroup.get(chat.id._serialized) || 0;
  if (now - lastTime < COOLDOWN_MS) return;

  const question = body.replace(/^(@bot|\/ai)\s+/i, '');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: question,
      config: {
        systemInstruction:
          'Waxaad tahay kaaliyaha group-ka. U jawaab af-Soomaali cad, gaaban, oo ixtiraam leh. Ha bixin jawaabo dhaadheer.'
      }
    });

    const reply = response.text?.trim() || 'Waan ka xumahay, jawaab lama helin.';
    lastReplyByGroup.set(chat.id._serialized, now);
    await msg.reply(reply);
  } catch (err) {
    console.error('Khalad AI:', err);
  }
});

client.initialize();
const http = require('http');
const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('Bot-ku wuu shaqaynayaa!');
});

const PORT = process.env.PORT || 10000;
server.listen(PORT, () => {
  console.log(`Server-ku wuxuu ka shaqaynayaa port-ka ${PORT}`);
});

