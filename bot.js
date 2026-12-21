const http = require('http');
const PORT = process.env.PORT || 10000;
http.createServer((req, res) => res.end('OK')).listen(PORT, '0.0.0.0');
