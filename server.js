const express = require('express');
const db = require('./db.js');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const multer = require('multer');
const { parse } = require('csv-parse/sync');
const QRCode = require('qrcode');
const os = require('os');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

const shortenLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again in a minute.' }
});

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Find local LAN IPv4 address (e.g. 192.168.x.x)
function getLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

// Build public base URL for a request.
// - Localhost -> use LAN IP so QR works on phones on the same Wi-Fi.
// - Cloud (Render/Railway) -> use req.protocol + host.
function getBaseUrl(req) {
  const host = req.get('host') || '';
  if (host.startsWith('localhost') || host.startsWith('127.0.0.1')) {
    const lanIp = getLanIp();
    const port = req.socket.localPort || process.env.PORT || 3000;
    if (lanIp) return `http://${lanIp}:${port}`;
  }
  return `${req.protocol}://${host}`;
}

// Live SSE clients: Map<code, Set<res>>
const liveClients = new Map();
function broadcastClick(code, clickData) {
  const set = liveClients.get(code);
  if (!set) return;
  const payload = `data: ${JSON.stringify(clickData)}\n\n`;
  set.forEach(res => res.write(payload));
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), lan_ip: getLanIp() });
});

function generateCode(length = 6) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function validateUrl(raw) {
  if (!raw || typeof raw !== 'string') return { error: 'URL is required' };
  const trimmed = raw.trim();
  if (trimmed.length > 2048) return { error: 'URL is too long' };
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol)) return { error: 'Invalid protocol' };
    if (!parsed.hostname || !parsed.hostname.includes('.')) return { error: 'Invalid hostname' };
    return { url: trimmed };
  } catch {
    return { error: 'Invalid URL' };
  }
}

// Single shorten
app.post('/shorten', shortenLimiter, (req, res) => {
  const result = validateUrl(req.body.url);
  if (result.error) return res.status(400).json({ error: result.error });

  let code = generateCode();
  while (db.prepare('SELECT 1 FROM links WHERE short_code = ?').get(code)) {
    code = generateCode();
  }

  db.prepare('INSERT INTO links (short_code, original_url) VALUES (?, ?)').run(code, result.url);
  const baseUrl = getBaseUrl(req);

  res.status(201).json({
    short_code: code,
    short_url: `${baseUrl}/${code}`,
    original_url: result.url
  });
});

// Bulk shorten via CSV
app.post('/shorten/bulk', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'CSV file is required' });

  let rows;
  try {
    rows = parse(req.file.buffer.toString('utf8'), { columns: false, skip_empty_lines: true });
  } catch {
    return res.status(400).json({ error: 'Could not parse CSV file' });
  }

  const baseUrl = getBaseUrl(req);
  const insert = db.prepare('INSERT INTO links (short_code, original_url) VALUES (?, ?)');
  const created = [];
  const failed = [];

  const tx = db.transaction((urls) => {
    for (const raw of urls) {
      const result = validateUrl(raw);
      if (result.error) {
        failed.push({ url: raw, error: result.error });
        continue;
      }
      let code = generateCode();
      while (db.prepare('SELECT 1 FROM links WHERE short_code = ?').get(code)) {
        code = generateCode();
      }
      insert.run(code, result.url);
      created.push({
        short_code: code,
        short_url: `${baseUrl}/${code}`,
        original_url: result.url
      });
    }
  });

  tx(rows.map(r => r[0]));
  res.json({ created_count: created.length, failed_count: failed.length, created, failed });
});

// List links
app.get('/links', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const rows = db.prepare(`
    SELECT
      l.id,
      l.short_code,
      l.original_url,
      l.created_at,
      COUNT(c.id) AS click_count
    FROM links l
    LEFT JOIN clicks c ON c.link_id = l.id
    GROUP BY l.id
    ORDER BY l.created_at DESC
  `).all();

  res.json(rows.map(r => ({ ...r, short_url: `${baseUrl}/${r.short_code}` })));
});

// Delete all
app.delete('/links', (req, res) => {
  db.prepare('DELETE FROM clicks').run();
  db.prepare('DELETE FROM links').run();
  res.json({ success: true });
});

// Delete one
app.delete('/links/:code', (req, res) => {
  const { code } = req.params;
  const link = db.prepare('SELECT id FROM links WHERE short_code = ?').get(code);
  if (!link) return res.status(404).json({ error: 'Short link not found' });

  db.prepare('DELETE FROM clicks WHERE link_id = ?').run(link.id);
  db.prepare('DELETE FROM links WHERE id = ?').run(link.id);
  res.json({ success: true });
});

// QR code (SVG) for a short link
app.get('/links/:code/qr', async (req, res) => {
  const { code } = req.params;
  const link = db.prepare('SELECT short_code FROM links WHERE short_code = ?').get(code);
  if (!link) return res.status(404).json({ error: 'Short link not found' });

  const shortUrl = `${getBaseUrl(req)}/${link.short_code}`;

  try {
    const svg = await QRCode.toString(shortUrl, {
      type: 'svg',
      margin: 1,
      width: 280,
      color: { dark: '#0A0A0F', light: '#FFFFFF' }
    });
    res.type('image/svg+xml').send(svg);
  } catch {
    res.status(500).json({ error: 'Could not generate QR code' });
  }
});

// Analytics
app.get('/links/:code/analytics', (req, res) => {
  const { code } = req.params;
  const baseUrl = getBaseUrl(req);
  const link = db.prepare('SELECT id, short_code, original_url, created_at FROM links WHERE short_code = ?').get(code);
  if (!link) return res.status(404).json({ error: 'Short link not found' });

  const totalClicks = db.prepare('SELECT COUNT(*) AS count FROM clicks WHERE link_id = ?').get(link.id).count;
  const clicksOverTime = db.prepare(`
    SELECT DATE(clicked_at) AS date, COUNT(*) AS count
    FROM clicks
    WHERE link_id = ?
    GROUP BY DATE(clicked_at)
    ORDER BY date ASC
  `).all(link.id);

  const referrers = db.prepare(`
    SELECT COALESCE(referrer, 'direct') AS referrer, COUNT(*) AS count
    FROM clicks
    WHERE link_id = ?
    GROUP BY referrer
    ORDER BY count DESC
    LIMIT 10
  `).all(link.id);

  res.json({
    link: { ...link, short_url: `${baseUrl}/${link.short_code}` },
    total_clicks: totalClicks,
    clicks_over_time: clicksOverTime,
    referrers
  });
});

// SSE stream for real-time clicks
app.get('/links/:code/stream', (req, res) => {
  const { code } = req.params;
  const link = db.prepare('SELECT id FROM links WHERE short_code = ?').get(code);
  if (!link) return res.status(404).end();

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  if (!liveClients.has(code)) liveClients.set(code, new Set());
  liveClients.get(code).add(res);

  req.on('close', () => {
    liveClients.get(code)?.delete(res);
  });
});

// Redirect and log click
app.get('/:code', (req, res) => {
  const { code } = req.params;
  const row = db.prepare('SELECT id, original_url FROM links WHERE short_code = ?').get(code);
  if (!row) return res.status(404).json({ error: 'Short link not found' });

  const referrer = req.get('referer') || 'direct';
  const userAgent = req.get('user-agent') || '';

  db.prepare('INSERT INTO clicks (link_id, referrer, user_agent) VALUES (?, ?, ?)').run(row.id, referrer === 'direct' ? null : referrer, userAgent);

  broadcastClick(code, {
    clicked_at: new Date().toISOString(),
    referrer,
    user_agent: userAgent.slice(0, 60)
  });

  res.redirect(302, row.original_url);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  const lanIp = getLanIp();
  console.log('Server started:');
  console.log(`  Port:    ${PORT}`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (lanIp && !process.env.PORT) console.log(`  Mobile:  http://${lanIp}:${PORT}  (same Wi-Fi)`);
});