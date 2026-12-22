import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import QRCode from 'qrcode';

// Anyone who scans the QR owns the bot, so the page needs a secret link.
// The secret lives on the volume so the link survives redeploys.
function loadKey(dir) {
  const file = path.join(dir, 'qr_key');
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, crypto.randomBytes(16).toString('hex'));
  }
  return fs.readFileSync(file, 'utf8').trim();
}

const page = (body) => `<!doctype html>
<html lang="so"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="5">
<title>HUYHUYDA AI</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;margin:32px 16px}img{width:100%;max-width:320px}button{font-size:18px;padding:14px 20px}.code{font:700 40px monospace;letter-spacing:4px;user-select:all}</style>
</head><body><h1>HUYHUYDA AI</h1>${body}</body></html>`;

export function startWeb(dir, port, number) {
  const key = loadKey(dir);
  // `wantCode` and `code` drive linking by phone number, for a single phone.
  const status = { qr: null, connected: false, wantCode: false, code: null, error: null };

  http
    .createServer(async (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      const allowed = url.searchParams.get('key') === key;

      // One code per button press: WhatsApp blocks numbers that ask too often.
      if (allowed && req.method === 'POST' && url.pathname === '/code') {
        if (!status.connected && !status.code && !status.wantCode) {
          status.error = null;
          status.wantCode = true;
          status.restart?.();
        }
        res.writeHead(303, { Location: `/qr?key=${key}` });
        return res.end();
      }

      if (url.pathname !== '/qr' || !allowed) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        return res.end('HUYHUYDA-AI running');
      }

      let body = '<p>Sug, QR-ka wuu soo socdaa...</p>';
      if (status.connected) {
        body = '<p>WhatsApp waa ku xiran yahay.</p>';
      } else if (status.code) {
        body =
          `<p class="code">${status.code}</p>` +
          '<p>WhatsApp → Linked devices → Link a device → Link with phone number, ' +
          'kadibna geli code-kan.</p>';
      } else if (status.wantCode) {
        body = '<p>Sug, code-ka wuu soo socdaa...</p>';
      } else if (status.qr) {
        const error = status.error
          ? '<p>WhatsApp wuu diiday code-ka. Sug saacad, kadib isku day.</p>'
          : '';
        body =
          error +
          `<form method="post" action="/code?key=${key}">` +
          `<button>I sii code (+${number})</button></form>` +
          '<p>Ama laba mobil haddaad haysato, QR-kan scan-garee:</p>' +
          `<img alt="QR" src="${await QRCode.toDataURL(status.qr, { width: 640 })}">`;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(page(body));
    })
    .listen(port, () => {
      console.log(`HTTP server listening on port ${port}`);
      const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
      const base = domain ? `https://${domain}` : `http://localhost:${port}`;
      console.log(`QR page: ${base}/qr?key=${key}`);
    });

  return status;
}
