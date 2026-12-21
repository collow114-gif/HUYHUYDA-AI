const http = require('http');

const PORT = process.env.PORT || 10000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('OK');
}).listen(PORT, '0.0.0.0', () => {
  console.log('HTTP OK on', PORT);
});

try {
  require('whatsapp-web.js');
  console.log('WA OK');
} catch (e) {
  console.error('WA ERR:', e.message);
}

try {
  require('@google/genai');
  console.log('AI OK');
} catch (e) {
  console.error('AI ERR:', e.message);
}
