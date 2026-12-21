const http = require('http');

const PORT = process.env.PORT || 10000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('OK');
}).listen(PORT, '0.0.0.0', () => {
  console.log('HTTP OK on', PORT);
});

for (const mod of ['whatsapp-web.js', 'qrcode-terminal', '@google/genai']) {
  try {
    require(mod);
    console.log('LOADED:', mod);
  } catch (e) {
    console.error('FAIL:', mod, e.message);
  }
}
