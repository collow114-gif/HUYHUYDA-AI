const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--no-zygote',
      '--single-process'
    ]
  }
});

client.on('qr', (qr) => {
  console.log('QR RECEIVED');
  qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
  console.log('Client is ready!');
});

client.on('auth_failure', (msg) => {
  console.error('AUTH FAILURE:', msg);
});

client.on('disconnected', (reason) => {
  console.log('Client disconnected:', reason);
});

async function startWhatsAppWithRetry() {
  try {
    console.log('Initializing WhatsApp client...');
    await client.initialize();
  } catch (err) {
    console.error('WhatsApp init failed, retrying in 20s:', err);
    setTimeout(startWhatsAppWithRetry, 20000);
  }
}

startWhatsAppWithRetry();
