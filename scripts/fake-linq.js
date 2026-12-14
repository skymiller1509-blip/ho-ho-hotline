// A pretend Linq API on localhost for checking request shapes. Never talks to the internet.
const http = require('http');
let n = 0;
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    console.log(JSON.stringify({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null }));
    if (req.url.endsWith('/typing')) { res.writeHead(204); return res.end(); }
    res.writeHead(req.url.endsWith('/messages') && req.method === 'POST' && !req.url.includes('/chats/') ? 202 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ chat_id: 'chat-' + (++n), message: { id: 'm' + n } }));
  });
}).listen(4010, () => console.log('fake linq on 4010'));
