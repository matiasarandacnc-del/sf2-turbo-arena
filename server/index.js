const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');

const ROOT_DIR = path.join(__dirname, '..');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const SPRITES_DIR = path.join(ROOT_DIR, 'data', 'sprites');
const USERS_DIR = path.join(ROOT_DIR, 'data', 'users');
const ASSETS_DIR = path.join(ROOT_DIR, 'public', 'assets');
fs.mkdirSync(SPRITES_DIR, { recursive: true });
fs.mkdirSync(USERS_DIR, { recursive: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// Lightweight .env loader (zero external dependencies)
function loadEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return;
  const lines = fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && v && !process.env[k]) process.env[k] = v;
  }
}
loadEnvFile();

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '24mb' }));

const publicDir = path.join(ROOT_DIR, 'public');
app.use(express.static(publicDir));
app.use('/sprites', express.static(SPRITES_DIR));
app.use('/user-files', express.static(USERS_DIR));

// Dedicated Agent Portal page (/agente) for Instinct or manual fulfillment
app.get('/agente', (_req, res) => {
  res.sendFile(path.join(publicDir, 'agente.html'));
});

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push({ iface: name, ip: net.address, url: `http://${net.address}:${PORT}` });
      }
    }
  }
  return urls;
}

app.get('/api/network-info', (_req, res) => {
  res.json({
    port: PORT,
    localhost: `http://localhost:${PORT}`,
    lan: getLanAddresses()
  });
});

function parseDataUrl(dataUrl) {
  const match = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function cleanSerial(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return s.slice(0, 16);
}

function generateUserSerial() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 30; tries++) {
    let code = 'SF-';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!fs.existsSync(path.join(USERS_DIR, code))) return code;
  }
  return 'SF-' + String(Date.now()).slice(-4);
}

function buildAgentPrompt(powerDesc) {
  const powerTxt = String(powerDesc || 'lanza un rayo de energía azul').trim().slice(0, 140);
  return [
    'Transforma a la persona de la foto adjunta en una hoja de sprites 2D de videojuego de pelea arcade estilo Super Street Fighter II Turbo (1992 Capcom, proporciones fieles al cuerpo real de la foto —respetando si es delgado, atlético, musculoso o robusto/con panza—, contornos negros definidos y sombreado pixel-art suave).',
    'Mantén 100% reconocible su cara, peinado, lentes/gorra/casco si tiene, contextura física exacta, uniforme/ropa y calzado de la foto.',
    '',
    'REGLAS ESTRICTAS DE FORMATO (MUY IMPORTANTE):',
    '- Imagen horizontal relación 3:2 con EXACTAMENTE 3 columnas x 2 filas (6 poses de cuerpo completo en total).',
    '- FONDO 100% VERDE CHROMA PURO, LISO Y UNIFORME (#00FF00) en toda la imagen.',
    '- SIN líneas de cuadrícula, SIN marcos, SIN texto, SIN números, SIN sombras en el piso, SIN escenario detrás.',
    '- Las 6 poses deben mirar TODAS HACIA LA DERECHA, tener la misma altura y escala, con margen verde libre alrededor de cada pose y los pies alineados abajo en cada fila:',
    '  1) Arriba-Izquierda: Pose de GUARDIA de pelea (rodillas flexionadas, puños arriba).',
    '  2) Arriba-Centro: Pose de CAMINAR / BLOQUEO defensivo avanzando.',
    '  3) Arriba-Derecha: PUÑETAZO fuerte con el brazo extendido hacia la derecha.',
    '  4) Abajo-Izquierda: PATADA alta de artes marciales extendida hacia la derecha.',
    `  5) Abajo-Centro: Pose de PODER ESPECIAL hacia la derecha (estilo Hadouken / ataque especial acorde a: "${powerTxt}").`,
    '  6) Abajo-Derecha: Pose de DAÑO RECIBIDO / retrocediendo hacia atrás por un golpe.'
  ].join('\n');
}

function readUserRecord(serial) {
  const dir = path.join(USERS_DIR, serial);
  const metaPath = path.join(dir, 'profile.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    const rec = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    // Also detect if an agent/git sync manually dropped sheet.png or sheet.jpg into the serial folder!
    if (rec.queueStatus === 'pending_sprite') {
      for (const candidate of ['sheet_raw.png', 'sheet_raw.jpg', 'sheet.png', 'sheet.jpg']) {
        if (fs.existsSync(path.join(dir, candidate))) {
          rec.queueStatus = 'awaiting_chroma';
          rec.rawAgentSheetUrl = `/user-files/${serial}/${candidate}?t=${Date.now()}`;
          fs.writeFileSync(metaPath, JSON.stringify(rec, null, 2), 'utf8');
          break;
        }
      }
    }
    return rec;
  } catch {
    return null;
  }
}

// ================= PERSISTENT USER SERIAL & AGENT QUEUE API =================

// Register or update a fighter with a persistent User Serial (SF-XXXX) on Drive D
app.post('/api/users/register', (req, res) => {
  try {
    const requested = cleanSerial(req.body?.serial);
    const serial = requested && requested.length >= 4 ? requested : generateUserSerial();
    const dir = path.join(USERS_DIR, serial);
    fs.mkdirSync(dir, { recursive: true });

    const existing = readUserRecord(serial) || {};
    const fighter = sanitizeFighter(req.body?.fighter) || existing.fighter;
    if (!fighter) return res.status(400).json({ error: 'Faltan datos del luchador.' });

    const enqueueForAgent = Boolean(req.body?.enqueueForAgent);
    const photo = parseDataUrl(req.body?.photoDataUrl);
    let photoUrl = existing.photoUrl || null;

    if (photo) {
      const ext = photo.mimeType.includes('png') ? 'png' : 'jpg';
      const photoFile = `photo.${ext}`;
      fs.writeFileSync(path.join(dir, photoFile), Buffer.from(photo.data, 'base64'));
      photoUrl = `/user-files/${serial}/${photoFile}`;
    }

    const promptText = buildAgentPrompt(fighter.power?.description);
    fs.writeFileSync(path.join(dir, 'prompt.txt'), promptText, 'utf8');

    const record = {
      serial,
      fighter,
      photoUrl,
      prompt: promptText,
      queueStatus: enqueueForAgent ? 'pending_sprite' : (existing.queueStatus || 'ready'),
      rawAgentSheetUrl: enqueueForAgent ? null : (existing.rawAgentSheetUrl || null),
      updatedAt: new Date().toISOString(),
      createdAt: existing.createdAt || new Date().toISOString()
    };

    // If re-enqueuing, clear any old sheet files so the watcher doesn't pick up stale files
    if (enqueueForAgent) {
      for (const f of ['sheet_raw.png', 'sheet_raw.jpg', 'sheet.png', 'sheet.jpg']) {
        const p = path.join(dir, f);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }

    fs.writeFileSync(path.join(dir, 'profile.json'), JSON.stringify(record, null, 2), 'utf8');
    res.json({ ok: true, serial, record });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch fighter & queue status by User Serial (works from any PC or Mobile!)
app.get('/api/users/:serial', (req, res) => {
  const serial = cleanSerial(req.params.serial);
  if (!serial) return res.status(400).json({ error: 'Serial inválido.' });
  const rec = readUserRecord(serial);
  if (!rec) return res.status(404).json({ error: `No encontramos ningún luchador con el serial "${serial}".` });
  res.json({ ok: true, record: rec });
});

// Mark chroma-keyed clean sheet ready after browser processes agent output
app.post('/api/users/:serial/confirm-clean', (req, res) => {
  try {
    const serial = cleanSerial(req.params.serial);
    const rec = readUserRecord(serial);
    if (!rec) return res.status(404).json({ error: 'Serial no encontrado.' });

    const sheetUrl = String(req.body?.spriteSheetUrl || '');
    if (sheetUrl.startsWith('/sprites/') || sheetUrl.startsWith('/user-files/')) {
      rec.fighter.spriteSheetUrl = sheetUrl;
      rec.fighter.spriteSource = 'gemini';
    }
    if (typeof req.body?.portrait === 'string' && req.body.portrait.length < 350000) {
      rec.fighter.portrait = req.body.portrait;
    }
    rec.queueStatus = 'ready';
    rec.updatedAt = new Date().toISOString();
    fs.writeFileSync(path.join(USERS_DIR, serial, 'profile.json'), JSON.stringify(rec, null, 2), 'utf8');
    res.json({ ok: true, record: rec });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List all pending sprite requests for Instinct (or any external worker/admin)
app.get('/api/queue/pending', (_req, res) => {
  const items = [];
  if (fs.existsSync(USERS_DIR)) {
    for (const entry of fs.readdirSync(USERS_DIR)) {
      const rec = readUserRecord(entry);
      if (rec && rec.queueStatus === 'pending_sprite') {
        items.push({
          serial: rec.serial,
          fighterName: rec.fighter?.name || 'LUCHADOR',
          powerName: rec.fighter?.power?.name || 'PODER',
          photoUrl: rec.photoUrl,
          prompt: rec.prompt,
          createdAt: rec.updatedAt || rec.createdAt,
          completeEndpoint: `/api/queue/${rec.serial}/complete`
        });
      }
    }
  }
  items.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  res.json({ ok: true, count: items.length, items });
});

// Also list recent completed serials for the /agente dashboard
app.get('/api/queue/all', (_req, res) => {
  const items = [];
  if (fs.existsSync(USERS_DIR)) {
    for (const entry of fs.readdirSync(USERS_DIR)) {
      const rec = readUserRecord(entry);
      if (rec) {
        items.push({
          serial: rec.serial,
          fighterName: rec.fighter?.name || 'LUCHADOR',
          queueStatus: rec.queueStatus,
          photoUrl: rec.photoUrl,
          prompt: rec.prompt,
          rawAgentSheetUrl: rec.rawAgentSheetUrl,
          spriteSheetUrl: rec.fighter?.spriteSheetUrl || null,
          updatedAt: rec.updatedAt || rec.createdAt
        });
      }
    }
  }
  items.sort((a, b) => (a.updatedAt > b.updatedAt ? -1 : 1));
  res.json({ ok: true, items });
});

// Complete a queued serial by uploading the generated 6-pose sprite sheet (from /agente or webhook)
app.post('/api/queue/:serial/complete', (req, res) => {
  try {
    const serial = cleanSerial(req.params.serial);
    const rec = readUserRecord(serial);
    if (!rec) return res.status(404).json({ error: `Serial "${serial}" no encontrado.` });

    const parsed = parseDataUrl(req.body?.dataUrl);
    if (!parsed) return res.status(400).json({ error: 'Enviá una imagen válida (PNG/JPG/WebP).' });

    const ext = parsed.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const fileName = `sheet_raw.${ext}`;
    const dir = path.join(USERS_DIR, serial);
    fs.writeFileSync(path.join(dir, fileName), Buffer.from(parsed.data, 'base64'));

    rec.queueStatus = 'awaiting_chroma';
    rec.rawAgentSheetUrl = `/user-files/${serial}/${fileName}?t=${Date.now()}`;
    rec.updatedAt = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'profile.json'), JSON.stringify(rec, null, 2), 'utf8');

    res.json({ ok: true, serial, status: rec.queueStatus, rawAgentSheetUrl: rec.rawAgentSheetUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= OPTIONAL DIRECT GEMINI API (IF USER HAS API KEY) =================
const GEMINI_IMAGE_MODELS = ['gemini-2.5-flash-image', 'gemini-2.0-flash-exp-image-generation'];

app.get('/api/ai-status', (_req, res) => {
  res.json({
    hasKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10),
    models: GEMINI_IMAGE_MODELS
  });
});

app.post('/api/save-gemini-key', (req, res) => {
  const key = String(req.body?.apiKey || '').trim();
  if (!key || key.length < 15) {
    return res.status(400).json({ error: 'Ingresá una Gemini API Key válida de Google AI Studio.' });
  }
  process.env.GEMINI_API_KEY = key;
  try {
    let content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
    if (/^GEMINI_API_KEY=/m.test(content)) content = content.replace(/^GEMINI_API_KEY=.*$/m, `GEMINI_API_KEY=${key}`);
    else content = (content ? content.trimEnd() + '\n' : '') + `GEMINI_API_KEY=${key}\n`;
    fs.writeFileSync(ENV_PATH, content, 'utf8');
    res.json({ ok: true, hasKey: true });
  } catch {
    res.status(500).json({ error: 'No se pudo guardar .env en disco D.' });
  }
});

async function callGeminiImage(apiKey, parts, aspectRatio = '3:2') {
  let lastError = null;
  for (const model of GEMINI_IMAGE_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio } }
      })
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      lastError = `${model}: ${json?.error?.message || `HTTP ${resp.status}`}`;
      if (resp.status === 401 || resp.status === 403) break;
      continue;
    }
    for (const c of json.candidates || []) {
      for (const part of c?.content?.parts || []) {
        const inline = part.inlineData || part.inline_data;
        if (inline && inline.data) {
          return { ok: true, modelUsed: model, mimeType: inline.mimeType || inline.mime_type || 'image/png', data: inline.data };
        }
      }
    }
    lastError = `${model} no devolvió imagen.`;
  }
  return { ok: false, error: lastError || 'Error en Gemini.' };
}

app.post('/api/generate-master-sprite', async (req, res) => {
  try {
    const apiKey = String(req.body?.apiKey || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) return res.status(400).json({ error: 'Falta tu Google Gemini API Key.' });
    const photo = parseDataUrl(req.body?.photoDataUrl);
    if (!photo) return res.status(400).json({ error: 'Subí primero una foto.' });
    const result = await callGeminiImage(apiKey, [
      { inlineData: { mimeType: photo.mimeType, data: photo.data } },
      { text: 'Transform the person in this full-body photo into a SINGLE full-body 2D Street Fighter II Turbo arcade sprite facing RIGHT in fighting guard stance on a 100% flat solid bright chroma-green (#00FF00) background, preserving exact face, build, outfit and shoes. NO shadows, NO text, NO borders.' }
    ], '1:1');
    if (!result.ok) return res.status(502).json({ error: result.error });
    const ext = result.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const fileName = `master_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    fs.writeFileSync(path.join(SPRITES_DIR, fileName), Buffer.from(result.data, 'base64'));
    res.json({ ok: true, modelUsed: result.modelUsed, masterUrl: `/sprites/${fileName}`, dataUrl: `data:${result.mimeType};base64,${result.data}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/generate-combat-sheet', async (req, res) => {
  try {
    const apiKey = String(req.body?.apiKey || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) return res.status(400).json({ error: 'Falta tu Google Gemini API Key.' });
    const photo = parseDataUrl(req.body?.photoDataUrl);
    const master = parseDataUrl(req.body?.masterDataUrl);
    if (!photo && !master) return res.status(400).json({ error: 'Falta la foto.' });
    const parts = [];
    if (master) parts.push({ inlineData: { mimeType: master.mimeType, data: master.data } });
    if (photo) parts.push({ inlineData: { mimeType: photo.mimeType, data: photo.data } });
    parts.push({ text: buildAgentPrompt(req.body?.powerDescription) });
    const result = await callGeminiImage(apiKey, parts, '3:2');
    if (!result.ok) return res.status(502).json({ error: result.error });
    const ext = result.mimeType.includes('jpeg') ? 'jpg' : 'png';
    const fileName = `raw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    fs.writeFileSync(path.join(SPRITES_DIR, fileName), Buffer.from(result.data, 'base64'));
    res.json({ ok: true, modelUsed: result.modelUsed, rawSpriteUrl: `/sprites/${fileName}`, dataUrl: `data:${result.mimeType};base64,${result.data}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/save-processed-sprite', (req, res) => {
  try {
    const dataUrl = String(req.body?.dataUrl || '');
    const match = dataUrl.match(/^data:image\/png;base64,(.+)$/);
    if (!match) return res.status(400).json({ error: 'Formato PNG inválido.' });
    const fileName = `sf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`;
    fs.writeFileSync(path.join(SPRITES_DIR, fileName), Buffer.from(match[1], 'base64'));
    res.json({ ok: true, url: `/sprites/${fileName}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ================= WEBSOCKET 1v1 MULTIPLAYER (LOW-LATENCY) =================
const server = http.createServer(app);
// Disable Nagle's algorithm so tiny fighting-game packets leave immediately (kills 40-80ms TCP delay!)
server.on('connection', (socket) => {
  socket.setNoDelay(true);
});
const wss = new WebSocketServer({ server, perMessageDeflate: false });
const rooms = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 20; tries++) {
    let code = '';
    for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function send(ws, payload) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(payload));
}

function sanitizeFighter(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const spriteUrl = typeof raw.spriteSheetUrl === 'string' &&
    (raw.spriteSheetUrl.startsWith('/sprites/') || raw.spriteSheetUrl.startsWith('/assets/') || raw.spriteSheetUrl.startsWith('/user-files/'))
    ? raw.spriteSheetUrl.slice(0, 160)
    : null;
  return {
    id: String(raw.id || 'fighter').slice(0, 48),
    serial: raw.serial ? cleanSerial(raw.serial) : null,
    name: String(raw.name || 'LUCHADOR').trim().slice(0, 18) || 'LUCHADOR',
    device: raw.device === 'MÓVIL' ? 'MÓVIL' : 'PC',
    physique: ['hombre_flaco', 'atletico', 'fuerte', 'hombre_robusto', 'mujer_normal', 'agil', 'mujer_robusta'].includes(raw.physique)
      ? raw.physique
      : 'atletico',
    traits: {
      heightScale: Math.max(0.86, Math.min(1.16, Number(raw.traits?.heightScale) || 1)),
      widthScale: Math.max(0.86, Math.min(1.18, Number(raw.traits?.widthScale) || 1)),
      heightCm: Number(raw.traits?.heightCm) || 177,
      weightKg: Number(raw.traits?.weightKg) || 76
    },
    spriteSheetUrl: spriteUrl,
    spriteSource: raw.spriteSource === 'gemini' ? 'gemini' : 'sf2_adapted',
    colors: {
      skin: String(raw.colors?.skin || '#d9a477').slice(0, 20),
      hair: String(raw.colors?.hair || '#1c1917').slice(0, 20),
      top: String(raw.colors?.top || '#1e293b').slice(0, 20),
      accent: String(raw.colors?.accent || '#38bdf8').slice(0, 20),
      pants: String(raw.colors?.pants || '#1d4ed8').slice(0, 20),
      shoes: String(raw.colors?.shoes || '#f8fafc').slice(0, 20)
    },
    portrait: typeof raw.portrait === 'string' && raw.portrait.length < 350000 ? raw.portrait : null,
    power: raw.power && typeof raw.power === 'object' ? raw.power : null
  };
}

function leaveCurrentRoom(ws) {
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  ws.roomCode = null;
  ws.role = null;
  if (!room) return;

  if (room.host === ws) {
    if (room.guest) {
      send(room.guest, { type: 'opponent_left', reason: 'El anfitrión salió de la sala.' });
      room.guest.roomCode = null;
      room.guest.role = null;
    }
    rooms.delete(code);
  } else if (room.guest === ws) {
    room.guest = null;
    room.guestFighter = null;
    send(room.host, { type: 'opponent_left', reason: 'Tu rival se desconectó.' });
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (rawMsg) => {
    let msg;
    try { msg = JSON.parse(rawMsg.toString()); } catch { return; }

    if (msg.type === 'create_room') {
      leaveCurrentRoom(ws);
      const fighter = sanitizeFighter(msg.fighter);
      if (!fighter) return send(ws, { type: 'error', message: 'Primero tenés que crear tu personaje.' });
      const code = generateCode();
      rooms.set(code, { code, host: ws, guest: null, hostFighter: fighter, guestFighter: null, createdAt: Date.now() });
      ws.roomCode = code;
      ws.role = 'p1';
      return send(ws, { type: 'room_created', code, role: 'p1' });
    }

    if (msg.type === 'join_room') {
      leaveCurrentRoom(ws);
      const code = String(msg.code || '').trim().toUpperCase();
      const fighter = sanitizeFighter(msg.fighter);
      if (!fighter) return send(ws, { type: 'error', message: 'Primero tenés que crear tu personaje.' });
      const room = rooms.get(code);
      if (!room) return send(ws, { type: 'error', message: `No existe la sala "${code}".` });
      if (room.guest) return send(ws, { type: 'error', message: `La sala "${code}" ya está llena (1v1).` });

      room.guest = ws;
      room.guestFighter = fighter;
      ws.roomCode = code;
      ws.role = 'p2';

      send(room.host, { type: 'match_ready', code, role: 'p1', p1: room.hostFighter, p2: room.guestFighter });
      send(room.guest, { type: 'match_ready', code, role: 'p2', p1: room.hostFighter, p2: room.guestFighter });
      return;
    }

    if (msg.type === 'leave_room') return leaveCurrentRoom(ws);

    if (msg.type === 'p2_input') {
      const room = rooms.get(ws.roomCode);
      if (room && room.guest === ws && room.host) {
        send(room.host, msg.m !== undefined ? { type: 'p2_input', m: msg.m } : { type: 'p2_input', input: msg.input });
      }
      return;
    }

    if (msg.type === 'state_sync') {
      const room = rooms.get(ws.roomCode);
      if (room && room.host === ws && room.guest) {
        const out = msg.s ? { type: 'state_sync', s: msg.s } : { type: 'state_sync', state: msg.state };
        if (msg.e && msg.e.length) out.e = msg.e;
        send(room.guest, out);
      }
      return;
    }

    if (msg.type === 'ping_ts') {
      return send(ws, { type: 'pong_ts', t: msg.t });
    }

    if (msg.type === 'rematch') {
      const room = rooms.get(ws.roomCode);
      if (!room) return;
      if (ws === room.host && room.guest) send(room.guest, { type: 'rematch' });
      else if (ws === room.guest && room.host) send(room.host, { type: 'rematch' });
    }
  });

  ws.on('close', () => leaveCurrentRoom(ws));
});

const interval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 20000);

wss.on('close', () => clearInterval(interval));

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🥊 SF2 TURBO ARENA servidor activo en:`);
  console.log(`   Juego PC:       http://localhost:${PORT}`);
  console.log(`   Portal Agente:  http://localhost:${PORT}/agente`);
  for (const l of getLanAddresses()) {
    console.log(`   Red/Móvil:      ${l.url}  (${l.iface})`);
  }
  console.log('');
});
