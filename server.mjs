import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = resolve(root, 'dist');
const port = Number(process.argv.find((arg) => arg.startsWith('--port='))?.split('=')[1] ?? 5173);
const bind = process.env.SHOW_BIND || '0.0.0.0';
const token = randomBytes(32).toString('hex');
const cookieName = 'survey_show_session';
const clients = new Map();
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};

function lanAddresses() {
  return Object.values(networkInterfaces()).flat().filter((entry) => entry && entry.family === 'IPv4' && !entry.internal).map((entry) => entry.address);
}

function passwordFromTerminal() {
  if (!process.stdin.isTTY) throw new Error('Set SHOW_PASSWORD when starting without a terminal.');
  return new Promise((resolvePassword, rejectPassword) => {
    let value = '';
    process.stdout.write('Show password: ');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const finish = (error) => {
      process.stdin.off('data', onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write('\n');
      if (error) rejectPassword(error);
      else resolvePassword(value);
    };
    const onKey = (chunk) => {
      for (const ch of chunk.toString()) {
        if (ch === '\u0003') return finish(new Error('Cancelled.'));
        if (ch === '\r' || ch === '\n') return finish();
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ' && ch !== '\u007f') value += ch;
      }
    };
    process.stdin.on('data', onKey);
  });
}

const password = process.env.SHOW_PASSWORD || await passwordFromTerminal();
if (!password) throw new Error('A nonempty show password is required.');

function validPassword(candidate) {
  if (typeof candidate !== 'string') return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(password);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authenticated(req) {
  return (req.headers.cookie || '').split(';').some((part) => part.trim() === `${cookieName}=${token}`);
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 256_000) throw new Error('Request too large');
  }
  return JSON.parse(text);
}

function lockPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Survey Showdown · Locked</title><style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1b37;color:#f8f4e9;font:16px system-ui,sans-serif;padding:24px}main{width:min(100%,390px);background:#162849;border:1px solid #65799b;border-radius:18px;padding:32px;box-shadow:0 20px 60px #0005}small{color:#e8bb69;letter-spacing:.18em;text-transform:uppercase;font-weight:700}h1{font-size:30px;margin:12px 0 6px}p{color:#c3cfdf;line-height:1.5}label{display:block;margin:26px 0 8px;font-weight:650}input{width:100%;padding:14px;font:inherit;color:#fff;background:#0b1931;border:1px solid #8293ae;border-radius:9px}input:focus{outline:2px solid #e8bb69}button{margin-top:18px;width:100%;border:0;border-radius:9px;padding:14px;background:#e8bb69;color:#10203a;font:700 16px system-ui;cursor:pointer}#error{color:#ffb6b6;min-height:1.5em}
  </style></head><body><main><small>Survey Showdown</small><h1>Enter show password</h1><p>Use the password set on the host laptop to open this screen.</p><form id="form"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" autofocus required><button>Unlock screen</button><p id="error" role="alert"></p></form></main><script>
  document.getElementById('form').addEventListener('submit',async e=>{e.preventDefault();const button=e.target.querySelector('button');button.disabled=true;const error=document.getElementById('error');error.textContent='';try{const r=await fetch('/api/unlock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.getElementById('password').value})});if(!r.ok){error.textContent='Incorrect password';button.disabled=false;return}location.reload()}catch{error.textContent='Cannot reach the host laptop';button.disabled=false}});
  </script></body></html>`;
}

function relay(sourceId, message) {
  const payload = `data: ${JSON.stringify({ serverTime: Date.now(), message })}\n\n`;
  for (const [id, client] of clients) if (id !== sourceId) client.write(payload);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/unlock') {
      const input = await body(req);
      if (!validPassword(input.password)) return json(res, 401, { error: 'Incorrect password' });
      res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
      return json(res, 200, { ok: true });
    }
    if (!authenticated(req)) {
      if (req.method === 'GET' && (req.headers.accept || '').includes('text/html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(lockPage());
      }
      return json(res, 401, { error: 'Locked' });
    }
    if (req.method === 'GET' && url.pathname === '/api/transport') return json(res, 200, { mode: 'network' });
    if (req.method === 'GET' && url.pathname === '/api/info') {
      return json(res, 200, { tvUrls: lanAddresses().map((ip) => `http://${ip}:${port}/#tv`) });
    }
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const id = url.searchParams.get('id');
      if (!id || id.length > 100) return json(res, 400, { error: 'Invalid client' });
      clients.get(id)?.end();
      clients.set(id, res);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write(': connected\n\n');
      req.on('close', () => { if (clients.get(id) === res) clients.delete(id); });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/message') {
      const input = await body(req);
      if (typeof input.id !== 'string' || input.id.length > 100 || !input.message || typeof input.message.t !== 'string') return json(res, 400, { error: 'Invalid message' });
      relay(input.id, input.message);
      return json(res, 200, { ok: true });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' });
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { return json(res, 400, { error: 'Invalid path' }); }
    const file = pathname === '/' ? join(dist, 'index.html') : resolve(dist, `.${pathname}`);
    if (file !== dist && !file.startsWith(dist + sep)) return json(res, 403, { error: 'Invalid path' });
    let target = file;
    try { if (!(await stat(target)).isFile()) throw new Error('Not a file'); }
    catch { if (extname(pathname)) return json(res, 404, { error: 'Not found' }); target = join(dist, 'index.html'); }
    const data = await readFile(target);
    res.writeHead(200, { 'Content-Type': mime[extname(target)] || 'application/octet-stream', 'Cache-Control': target.endsWith('index.html') ? 'no-store' : 'public, max-age=3600' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    if (!res.headersSent) json(res, 400, { error: 'Invalid request' });
    else res.end();
  }
});

setInterval(() => { for (const client of clients.values()) client.write(': heartbeat\n\n'); }, 20_000).unref();
server.listen(port, bind, () => {
  console.log(`Host dashboard: http://127.0.0.1:${port}/`);
  for (const ip of lanAddresses()) console.log(`Audience display (second laptop): http://${ip}:${port}/#tv`);
  console.log('Both screens use the show password. Press Ctrl+C to stop.');
});
