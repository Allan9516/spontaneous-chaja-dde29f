// Sukkerstorm familie-rangliste – Cloudflare Worker
// Kræver en D1-binding med variabelnavnet DB (se opsætningsguiden).
// Gemmer kun: kaldenavn, højeste bane, stjerner, ugens stjerner og tidspunkter.
// Gemmer ikke IP-adresser, email, lokation eller analytics. Koder og tokens gemmes kun som SHA-256-hash.

const MAX_BODY = 4096;          // højeste tilladte request-størrelse i bytes
const MAX_PLAYERS = 30;         // højeste antal spillere pr. familie
const MAX_LEVEL = 10000;        // højeste bane serveren accepterer
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // uden I, O, 0 og 1
const NAME_RE = /^[A-Za-z0-9ÆØÅæøåÄÖÜäöüß \-]{2,16}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });
}
// Forventede fejl (forkert kode, fuld familie osv.) svares med 200 og ok:false, så telefonens konsol ikke fyldes med fejl.
const fail = (error, status = 200) => json({ ok: false, error }, status);

// ---------- hjælpefunktioner ----------
function randomString(len, alphabet) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('sukkerstorm:' + text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function normCode(raw) {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) return null;
  for (const ch of c) if (!ALPHABET.includes(ch)) return null;
  return c;
}
const showCode = c => c.slice(0, 4) + '-' + c.slice(4);
function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  const n = raw.replace(/\s+/g, ' ').trim();
  return NAME_RE.test(n) ? n : null;
}
function cleanLevel(v) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(MAX_LEVEL, n));
}
// Stjerner kan højst være 3 pr. klaret bane. Level er højeste ulåste bane, så level-1 baner er klaret.
function cleanStars(v, level) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3 * (level - 1), n));
}
const isId = v => typeof v === 'string' && /^[a-f0-9]{24}$/.test(v);
const isToken = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);

// Ugen følger Europe/Copenhagen (ISO-uge, mandag til søndag), fx "2026-W52"
function weekKey(now = new Date()) {
  const parts = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).forEach(p => (parts[p.type] = p.value));
  const d = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return d.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
}

async function readBody(request) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) return { error: 'too_large' };
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: 'too_large' };
  try {
    const data = JSON.parse(text || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'bad_request' };
    return { data };
  } catch {
    return { error: 'bad_request' };
  }
}

async function familyByCode(env, code) {
  return env.DB.prepare('SELECT id, admin_token_hash FROM families WHERE code_hash = ?').bind(await sha256('code:' + code)).first();
}
async function playerAuth(env, familyId, playerId, token) {
  if (!isId(playerId) || !isToken(token)) return null;
  const p = await env.DB.prepare('SELECT * FROM players WHERE id = ? AND family_id = ?').bind(playerId, familyId).first();
  if (!p) return null;
  return p.token_hash === (await sha256('player:' + token)) ? p : null;
}
async function countPlayers(env, familyId) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM players WHERE family_id = ?').bind(familyId).first();
  return r ? r.n : 0;
}
async function addPlayer(env, familyId, name, level, stars) {
  const id = randomHex(12), token = randomHex(32), now = Date.now();
  await env.DB.prepare(
    'INSERT INTO players (id, family_id, name, level, stars, week_key, week_base, week_stars, token_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)'
  ).bind(id, familyId, name, level, stars, weekKey(), stars, await sha256('player:' + token), now, now).run();
  return { playerId: id, token };
}

// ---------- endpoints ----------
async function create(env, d) {
  const name = cleanName(d.name);
  if (!name) return fail('bad_name');
  const level = cleanLevel(d.level), stars = cleanStars(d.stars, level);
  let code = null;
  for (let i = 0; i < 8 && !code; i++) {
    const c = randomString(8, ALPHABET);
    if (!(await familyByCode(env, c))) code = c;
  }
  if (!code) return fail('server', 500);
  const familyId = randomHex(12), adminToken = randomHex(32);
  await env.DB.prepare('INSERT INTO families (id, code_hash, admin_token_hash, created_at) VALUES (?, ?, ?, ?)')
    .bind(familyId, await sha256('code:' + code), await sha256('admin:' + adminToken), Date.now()).run();
  const p = await addPlayer(env, familyId, name, level, stars);
  return json({ ok: true, code: showCode(code), playerId: p.playerId, token: p.token, adminToken, name });
}

async function join(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const name = cleanName(d.name);
  if (!name) return fail('bad_name');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  if ((await countPlayers(env, fam.id)) >= MAX_PLAYERS) return fail('full');
  const level = cleanLevel(d.level), stars = cleanStars(d.stars, level);
  const p = await addPlayer(env, fam.id, name, level, stars);
  return json({ ok: true, code: showCode(code), playerId: p.playerId, token: p.token, name });
}

async function sync(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  const p = await playerAuth(env, fam.id, d.playerId, d.token);
  if (!p) return fail('unauthorized');
  // Bane og stjerner falder aldrig: vi beholder den højeste kendte værdi
  const level = Math.max(p.level, cleanLevel(d.level));
  const stars = Math.max(p.stars, cleanStars(d.stars, level));
  const wk = weekKey();
  // Ny uge: udgangspunktet er de sidst kendte stjerner fra før den nye uge
  const base = p.week_key === wk ? p.week_base : p.stars;
  const weekStars = Math.max(0, stars - base);
  await env.DB.prepare('UPDATE players SET level = ?, stars = ?, week_key = ?, week_base = ?, week_stars = ?, updated_at = ? WHERE id = ?')
    .bind(level, stars, wk, base, weekStars, Date.now(), p.id).run();
  return json({ ok: true });
}

async function leaderboard(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  const wk = weekKey();
  const { results } = await env.DB.prepare(
    'SELECT id, name, level, stars, week_key, week_stars, updated_at FROM players WHERE family_id = ?'
  ).bind(fam.id).all();
  const players = (results || []).map(r => ({
    id: r.id,
    name: r.name,
    level: r.level,
    stars: r.stars,
    week: r.week_key === wk ? r.week_stars : 0,
    last: r.updated_at,
  }));
  return json({ ok: true, code: showCode(code), week: wk, players });
}

async function rename(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const name = cleanName(d.name);
  if (!name) return fail('bad_name');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  const p = await playerAuth(env, fam.id, d.playerId, d.token);
  if (!p) return fail('unauthorized');
  await env.DB.prepare('UPDATE players SET name = ?, updated_at = ? WHERE id = ?').bind(name, Date.now(), p.id).run();
  return json({ ok: true, name });
}

async function leave(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  const p = await playerAuth(env, fam.id, d.playerId, d.token);
  if (!p) return fail('unauthorized');
  await env.DB.prepare('DELETE FROM players WHERE id = ?').bind(p.id).run();
  if ((await countPlayers(env, fam.id)) === 0) await env.DB.prepare('DELETE FROM families WHERE id = ?').bind(fam.id).run();
  return json({ ok: true });
}

async function adminRemove(env, d) {
  const code = normCode(d.code);
  if (!code) return fail('bad_code');
  const fam = await familyByCode(env, code);
  if (!fam) return fail('bad_code');
  if (!isToken(d.adminToken) || fam.admin_token_hash !== (await sha256('admin:' + d.adminToken))) return fail('unauthorized');
  if (!isId(d.playerId)) return fail('bad_request');
  const r = await env.DB.prepare('DELETE FROM players WHERE id = ? AND family_id = ?').bind(d.playerId, fam.id).run();
  return json({ ok: true, removed: r && r.meta ? r.meta.changes : 0 });
}

const ROUTES = {
  '/api/family/create': create,
  '/api/family/join': join,
  '/api/family/sync': sync,
  '/api/family/leaderboard': leaderboard,
  '/api/family/rename': rename,
  '/api/family/leave': leave,
  '/api/family/admin/remove': adminRemove,
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    try {
      if (pathname === '/api/health' && request.method === 'GET') {
        let db = false;
        try { db = !!env.DB && !!(await env.DB.prepare('SELECT COUNT(*) AS n FROM families').first()); } catch { db = false; }
        return json({ ok: true, service: 'sukkerstorm-family', db, week: weekKey() });
      }
      const handler = ROUTES[pathname];
      if (!handler) return fail('not_found', 404);
      if (request.method !== 'POST') return fail('bad_request', 405);
      if (!env.DB) return fail('no_database', 503);
      const { data, error } = await readBody(request);
      if (error) return fail(error, error === 'too_large' ? 413 : 400);
      return await handler(env, data);
    } catch (e) {
      return fail('server', 500);
    }
  },
};
