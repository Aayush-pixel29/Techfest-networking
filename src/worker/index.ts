import { IITB_ZONES } from '../shared/campus';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

interface UserRow {
  id: string;
  pass_serial: string;
  session_token_hash: string;
  connect_code: string;
  name: string;
  designation: string;
  college: string;
  workshop: string;
  looking_for: string;
  why_here: string;
  photo_data: string;
  social_url: string;
  zone_id: string;
  lat: number;
  lng: number;
  share_location: number;
  discoverable: number;
  last_seen: number;
  created_at: number;
  connection_count?: number;
  met_zone_id?: string;
  met_at?: number;
  my_note?: string;
}

const SECURITY_HEADERS: Record<string, string> = {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://*.basemaps.cartocdn.com; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(self)',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};

const ALLOWED_SOCIAL_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'linkedin.com',
  'www.linkedin.com',
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'instagram.com',
  'www.instagram.com',
  't.me',
  'wa.me',
  'youtube.com',
  'www.youtube.com',
]);

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

function withSecurityHeaders(res: Response): Response {
  const next = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    next.headers.set(k, v);
  }
  return next;
}

function randomHex(bytesLen: number): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateCardSerial(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < 4; i++) suffix += chars[bytes[i] % chars.length];
  return `TF-${suffix}`;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function validateSocialUrl(raw: string): { ok: boolean; value: string } {
  const trimmed = raw.trim().slice(0, 200);
  if (!trimmed) return { ok: true, value: '' };

  let candidate = trimmed;
  if (candidate.startsWith('@')) {
    const handle = candidate.slice(1).replace(/[^a-zA-Z0-9._]/g, '');
    if (!handle) return { ok: false, value: '' };
    candidate = `https://instagram.com/${handle}`;
  } else if (/^\+?\d[\d\s-]{8,15}$/.test(candidate)) {
    candidate = `https://wa.me/${candidate.replace(/[^\d]/g, '')}`;
  } else if (
    /^[a-zA-Z0-9._]{2,30}$/.test(candidate) &&
    !/\.(com|in|io|me|org|net|co|dev|app|ai)$/i.test(candidate)
  ) {
    candidate = `https://instagram.com/${candidate}`;
  } else if (!candidate.startsWith('https://')) {
    if (candidate.startsWith('http://')) {
      candidate = `https://${candidate.slice(7)}`;
    } else if (!candidate.includes('://')) {
      candidate = `https://${candidate}`;
    } else {
      return { ok: false, value: '' };
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return { ok: false, value: '' };
    }
    if (!ALLOWED_SOCIAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      return { ok: false, value: '' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, value: '' };
  }
}

function validatePhotoData(raw: unknown): { ok: boolean; value: string } {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: true, value: '' };
  const match = raw.match(/^data:image\/(jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { ok: false, value: '' };

  const mime = match[1];
  const b64 = match[2];
  if (b64.length > 210_000) return { ok: false, value: '' };

  try {
    const binary = atob(b64.slice(0, 64));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    if (mime === 'jpeg') {
      if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
        return { ok: false, value: '' };
      }
    } else if (mime === 'webp') {
      const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
      const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      if (bytes.length < 12 || riff !== 'RIFF' || webp !== 'WEBP') {
        return { ok: false, value: '' };
      }
    }
    return { ok: true, value: raw };
  } catch {
    return { ok: false, value: '' };
  }
}

function resolveCoords(zoneId: string, lat?: unknown, lng?: unknown) {
  const zone = IITB_ZONES.find((z) => z.id === zoneId) ?? IITB_ZONES[0];
  const parsedLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : null;
  const parsedLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : null;

  if (
    parsedLat !== null &&
    parsedLng !== null &&
    parsedLat > 19.115 &&
    parsedLat < 19.155 &&
    parsedLng > 72.895 &&
    parsedLng < 72.935
  ) {
    return { zone_id: zone.id, lat: Number(parsedLat.toFixed(6)), lng: Number(parsedLng.toFixed(6)) };
  }

  const jitterLat = (Math.random() - 0.5) * 0.00045;
  const jitterLng = (Math.random() - 0.5) * 0.00045;
  return {
    zone_id: zone.id,
    lat: Number((zone.lat + jitterLat).toFixed(6)),
    lng: Number((zone.lng + jitterLng).toFixed(6)),
  };
}

function serializeSelf(row: UserRow) {
  return {
    id: row.id,
    pass_serial: row.pass_serial,
    connect_code: row.connect_code,
    name: row.name,
    designation: row.designation,
    college: row.college,
    workshop: row.workshop,
    looking_for: row.looking_for || 'Networking',
    why_here: row.why_here,
    photo_data: row.photo_data,
    social_url: row.social_url,
    zone_id: row.zone_id,
    lat: row.lat,
    lng: row.lng,
    share_location: Boolean(row.share_location),
    discoverable: Boolean(row.discoverable),
    last_seen: row.last_seen,
    created_at: row.created_at,
    connection_count: Number(row.connection_count ?? 0),
  };
}

function serializeConnection(row: UserRow) {
  const shareLoc = Boolean(row.share_location);
  return {
    id: row.id,
    pass_serial: row.pass_serial,
    name: row.name,
    designation: row.designation,
    college: row.college,
    workshop: row.workshop,
    looking_for: row.looking_for || 'Networking',
    why_here: row.why_here,
    photo_data: row.photo_data,
    social_url: row.social_url,
    zone_id: shareLoc ? row.zone_id : 'hidden',
    lat: shareLoc ? row.lat : null,
    lng: shareLoc ? row.lng : null,
    share_location: shareLoc,
    discoverable: Boolean(row.discoverable),
    last_seen: row.last_seen,
    created_at: row.created_at,
    connection_count: Number(row.connection_count ?? 0),
    met_zone_id: row.met_zone_id,
    met_at: row.met_at,
    my_note: row.my_note ?? '',
  };
}

async function authenticate(request: Request, env: Env): Promise<UserRow | null> {
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return null;
  const rawToken = auth.slice(7).trim();
  if (rawToken.length < 32 || rawToken.length > 128) return null;

  const hash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(`
    SELECT u.*,
      (SELECT COUNT(*) FROM connections c WHERE c.user_a = u.id OR c.user_b = u.id) AS connection_count
    FROM users u
    WHERE u.session_token_hash = ?
  `)
    .bind(hash)
    .first<UserRow>();

  if (!row || !timingSafeHexEqual(row.session_token_hash, hash)) return null;
  return row;
}

async function readJsonBody(request: Request, maxBytes = 260_000): Promise<Record<string, unknown> | null> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > maxBytes) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith('/api/')) {
      const assetRes = await env.ASSETS.fetch(request);
      return withSecurityHeaders(assetRes);
    }

    const clientIp = request.headers.get('cf-connecting-ip') ?? 'local';

    try {
      if (pathname === '/api/health' && request.method === 'GET') {
        return json({ ok: true, now: Date.now() });
      }

      // GET /api/stats — Anonymous live Techfest counter (zero PII)
      if (pathname === '/api/stats' && request.method === 'GET') {
        const uCount = await env.DB.prepare('SELECT COUNT(*) AS c FROM users').first<{ c: number }>();
        const cCount = await env.DB.prepare('SELECT COUNT(*) AS c FROM connections').first<{ c: number }>();
        return json({
          total_cards: Number(uCount?.c ?? 0),
          total_connections: Number(cCount?.c ?? 0),
        });
      }

      // GET /api/connect-preview/:code — Unguessable 128-bit QR preview
      const previewMatch = pathname.match(/^\/api\/connect-preview\/([a-f0-9]{32})$/);
      if (previewMatch && request.method === 'GET') {
        if (!checkRateLimit(`preview:${clientIp}`, 40, 60_000)) {
          return json({ error: 'Too many scan attempts. Wait a moment.' }, 429);
        }
        const code = previewMatch[1];
        const row = await env.DB.prepare(
          'SELECT pass_serial, name, designation, college, workshop, looking_for, why_here, photo_data, zone_id, share_location FROM users WHERE connect_code = ?'
        )
          .bind(code)
          .first<UserRow>();

        if (!row) return json({ error: 'QR card expired or rotated' }, 404);
        return json({
          preview: {
            pass_serial: row.pass_serial,
            name: row.name,
            designation: row.designation,
            college: row.college,
            workshop: row.workshop,
            looking_for: row.looking_for || 'Networking',
            why_here: row.why_here,
            photo_data: row.photo_data,
            zone_id: row.share_location ? row.zone_id : 'lhc',
          },
        });
      }

      // POST /api/users — Create your 3D Techfest Card
      if (pathname === '/api/users' && request.method === 'POST') {
        if (!checkRateLimit(`signup:${clientIp}`, 120, 3600_000)) {
          return json({ error: 'Rate limit reached. Try again later.' }, 429);
        }
        const body = await readJsonBody(request);
        if (!body) return json({ error: 'Invalid or oversized payload (max 250KB)' }, 400);

        const name = cleanText(body.name, 50);
        const designation = cleanText(body.designation, 50) || 'Student';
        const college = cleanText(body.college, 70);
        const workshop = cleanText(body.workshop, 50) || 'Full Stack Dev';
        const looking_for = cleanText(body.looking_for, 40) || 'Networking';
        const why_here = cleanText(body.why_here, 140);
        const zone_id_raw = cleanText(body.zone_id, 30) || 'lhc';
        const share_location = body.share_location === false ? 0 : 1;
        const discoverable = body.discoverable === true ? 1 : 0;
        const scanned_code = cleanText(body.connect_code, 64);

        if (!name || !why_here) {
          return json({ error: 'Name and "About you" are required.' }, 400);
        }

        const socialCheck = validateSocialUrl(cleanText(body.social_url, 200));
        if (!socialCheck.ok) {
          return json(
            {
              error:
                'Social link must be an Instagram handle or valid LinkedIn, GitHub, X, Telegram, or WhatsApp link.',
            },
            400
          );
        }

        const photoCheck = validatePhotoData(body.photo_data);
        if (!photoCheck.ok) {
          return json({ error: 'Invalid photo format or file too large (max 150KB JPEG/WebP).' }, 400);
        }

        const now = Date.now();
        const id = randomHex(12);
        const pass_serial = generateCardSerial();
        const session_token = randomHex(32);
        const session_token_hash = await sha256Hex(session_token);
        const connect_code = randomHex(16);
        const coords = resolveCoords(zone_id_raw, body.lat, body.lng);

        await env.DB.prepare(`
          INSERT INTO users (
            id, pass_serial, session_token_hash, connect_code,
            name, designation, college, workshop, looking_for, why_here,
            photo_data, social_url, zone_id, lat, lng,
            share_location, discoverable, last_seen, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
          .bind(
            id,
            pass_serial,
            session_token_hash,
            connect_code,
            name,
            designation,
            college,
            workshop,
            looking_for,
            why_here,
            photoCheck.value,
            socialCheck.value,
            coords.zone_id,
            coords.lat,
            coords.lng,
            share_location,
            discoverable,
            now,
            now
          )
          .run();

        let connectedUser: ReturnType<typeof serializeConnection> | null = null;
        if (/^[a-f0-9]{32}$/.test(scanned_code)) {
          const target = await env.DB.prepare(`
            SELECT u.*,
              (SELECT COUNT(*) FROM connections c WHERE c.user_a = u.id OR c.user_b = u.id) AS connection_count
            FROM users u
            WHERE u.connect_code = ?
          `)
            .bind(scanned_code)
            .first<UserRow>();
          if (target && target.id !== id) {
            const [userA, userB] = id < target.id ? [id, target.id] : [target.id, id];
            const connUid = `cn_${randomHex(16)}`;
            await env.DB.prepare(
              'INSERT OR IGNORE INTO connections (connection_uid, user_a, user_b, met_zone_id, created_at) VALUES (?, ?, ?, ?, ?)'
            )
              .bind(connUid, userA, userB, coords.zone_id, now)
              .run();
            connectedUser = serializeConnection(target);
          }
        }

        const created = await env.DB.prepare(`
          SELECT u.*,
            (SELECT COUNT(*) FROM connections c WHERE c.user_a = u.id OR c.user_b = u.id) AS connection_count
          FROM users u
          WHERE u.id = ?
        `)
          .bind(id)
          .first<UserRow>();

        return json(
          {
            user: created ? serializeSelf(created) : null,
            session_token,
            connected_user: connectedUser,
          },
          201
        );
      }

      // All remaining endpoints require Bearer auth
      const actor = await authenticate(request, env);
      if (!actor) return json({ error: 'Unauthorized' }, 401);

      // GET /api/me — Own card, mutual connections (with private notes), graph edges, pings
      if (pathname === '/api/me' && request.method === 'GET') {
        const connectionsRes = await env.DB.prepare(`
          SELECT
            u.*,
            c.met_zone_id AS met_zone_id,
            c.created_at AS met_at,
            COALESCE(n.note, '') AS my_note,
            (SELECT COUNT(*) FROM connections c2 WHERE c2.user_a = u.id OR c2.user_b = u.id) AS connection_count
          FROM connections c
          JOIN users u ON u.id = CASE WHEN c.user_a = ? THEN c.user_b ELSE c.user_a END
          LEFT JOIN connection_notes n ON n.owner_user_id = ? AND n.target_user_id = u.id
          WHERE c.user_a = ? OR c.user_b = ?
          ORDER BY c.created_at DESC
          LIMIT 250
        `)
          .bind(actor.id, actor.id, actor.id, actor.id)
          .all<UserRow>();

        const connections = (connectionsRes.results ?? []).map(serializeConnection);

        const edgesRes = await env.DB.prepare(`
          WITH my_net AS (
            SELECT ? AS uid
            UNION
            SELECT CASE WHEN user_a = ? THEN user_b ELSE user_a END AS uid
            FROM connections
            WHERE user_a = ? OR user_b = ?
          )
          SELECT c.user_a, c.user_b, c.met_zone_id, c.created_at
          FROM connections c
          WHERE c.user_a IN (SELECT uid FROM my_net)
            AND c.user_b IN (SELECT uid FROM my_net)
          ORDER BY c.created_at DESC
          LIMIT 400
        `)
          .bind(actor.id, actor.id, actor.id, actor.id)
          .all<{ user_a: string; user_b: string; met_zone_id: string; created_at: number }>();

        const pingsRes = await env.DB.prepare(`
          SELECT p.*, fu.name AS from_name, tu.name AS to_name
          FROM pings p
          JOIN users fu ON fu.id = p.from_user_id
          JOIN users tu ON tu.id = p.to_user_id
          WHERE p.to_user_id = ? OR p.from_user_id = ?
          ORDER BY p.created_at DESC
          LIMIT 40
        `)
          .bind(actor.id, actor.id)
          .all();

        return json({
          me: serializeSelf(actor),
          connections,
          edges: edgesRes.results ?? [],
          pings: pingsRes.results ?? [],
        });
      }

      // GET /api/discover — ONLY users who explicitly opted into discoverable = 1 (never leaks GPS or social URL)
      if (pathname === '/api/discover' && request.method === 'GET') {
        const res = await env.DB.prepare(`
          SELECT id, pass_serial, name, designation, college, workshop, looking_for, why_here, photo_data, zone_id, share_location
          FROM users
          WHERE discoverable = 1 AND id != ?
          ORDER BY last_seen DESC
          LIMIT 60
        `)
          .bind(actor.id)
          .all<UserRow>();

        const cards = (res.results ?? []).map((r) => ({
          id: r.id,
          pass_serial: r.pass_serial,
          name: r.name,
          designation: r.designation,
          college: r.college,
          workshop: r.workshop,
          looking_for: r.looking_for || 'Networking',
          why_here: r.why_here,
          photo_data: r.photo_data,
          zone_id: r.share_location ? r.zone_id : 'hidden',
        }));

        return json({ cards });
      }

      // PATCH /api/me — Update card details, location, discoverability
      if (pathname === '/api/me' && request.method === 'PATCH') {
        if (!checkRateLimit(`patch:${actor.id}`, 30, 60_000)) {
          return json({ error: 'Too many updates' }, 429);
        }
        const body = await readJsonBody(request);
        if (!body) return json({ error: 'Invalid payload' }, 400);

        const name = body.name !== undefined ? cleanText(body.name, 50) || actor.name : actor.name;
        const designation =
          body.designation !== undefined ? cleanText(body.designation, 50) || actor.designation : actor.designation;
        const college = body.college !== undefined ? cleanText(body.college, 70) : actor.college;
        const workshop =
          body.workshop !== undefined ? cleanText(body.workshop, 50) || actor.workshop : actor.workshop;
        const looking_for =
          body.looking_for !== undefined ? cleanText(body.looking_for, 40) || actor.looking_for : actor.looking_for;
        const why_here =
          body.why_here !== undefined ? cleanText(body.why_here, 140) || actor.why_here : actor.why_here;
        const share_location =
          body.share_location !== undefined ? (body.share_location ? 1 : 0) : actor.share_location;
        const discoverable =
          body.discoverable !== undefined ? (body.discoverable ? 1 : 0) : actor.discoverable;

        let social_url = actor.social_url;
        if (body.social_url !== undefined) {
          const check = validateSocialUrl(cleanText(body.social_url, 200));
          if (!check.ok) return json({ error: 'Invalid social URL' }, 400);
          social_url = check.value;
        }

        let photo_data = actor.photo_data;
        if (body.photo_data !== undefined) {
          const check = validatePhotoData(body.photo_data);
          if (!check.ok) return json({ error: 'Invalid photo (max 150KB JPEG/WebP)' }, 400);
          photo_data = check.value;
        }

        const nextZone = body.zone_id !== undefined ? cleanText(body.zone_id, 30) || actor.zone_id : actor.zone_id;
        const coords =
          body.zone_id !== undefined || body.lat !== undefined
            ? resolveCoords(nextZone, body.lat, body.lng)
            : { zone_id: actor.zone_id, lat: actor.lat, lng: actor.lng };

        const now = Date.now();
        await env.DB.prepare(`
          UPDATE users
          SET name = ?, designation = ?, college = ?, workshop = ?, looking_for = ?, why_here = ?,
              photo_data = ?, social_url = ?, zone_id = ?, lat = ?, lng = ?,
              share_location = ?, discoverable = ?, last_seen = ?
          WHERE id = ?
        `)
          .bind(
            name,
            designation,
            college,
            workshop,
            looking_for,
            why_here,
            photo_data,
            social_url,
            coords.zone_id,
            coords.lat,
            coords.lng,
            share_location,
            discoverable,
            now,
            actor.id
          )
          .run();

        const updated = await env.DB.prepare(`
          SELECT u.*,
            (SELECT COUNT(*) FROM connections c WHERE c.user_a = u.id OR c.user_b = u.id) AS connection_count
          FROM users u
          WHERE u.id = ?
        `)
          .bind(actor.id)
          .first<UserRow>();

        return json({ me: updated ? serializeSelf(updated) : null });
      }

      // DELETE /api/me — DPDP right to erase your card & connections completely
      if (pathname === '/api/me' && request.method === 'DELETE') {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM connection_notes WHERE owner_user_id = ? OR target_user_id = ?').bind(actor.id, actor.id),
          env.DB.prepare('DELETE FROM pings WHERE from_user_id = ? OR to_user_id = ?').bind(actor.id, actor.id),
          env.DB.prepare('DELETE FROM connections WHERE user_a = ? OR user_b = ?').bind(actor.id, actor.id),
          env.DB.prepare('DELETE FROM users WHERE id = ?').bind(actor.id),
        ]);
        return json({ deleted: true });
      }

      // POST /api/me/rotate-code — Invalidate leaked QR links
      if (pathname === '/api/me/rotate-code' && request.method === 'POST') {
        if (!checkRateLimit(`rotate:${actor.id}`, 10, 60_000)) {
          return json({ error: 'Too many rotations' }, 429);
        }
        const nextCode = randomHex(16);
        await env.DB.prepare('UPDATE users SET connect_code = ?, last_seen = ? WHERE id = ?')
          .bind(nextCode, Date.now(), actor.id)
          .run();
        return json({ connect_code: nextCode });
      }

      // POST /api/connect — Mutual QR connection using secret 128-bit connect_code
      if (pathname === '/api/connect' && request.method === 'POST') {
        if (!checkRateLimit(`connect:${actor.id}`, 25, 60_000)) {
          return json({ error: 'Too many scan connections' }, 429);
        }
        const body = await readJsonBody(request, 2048);
        const code = body ? cleanText(body.connect_code, 64) : '';
        if (!/^[a-f0-9]{32}$/.test(code)) {
          return json({ error: 'Invalid QR code token' }, 400);
        }

        const target = await env.DB.prepare(`
          SELECT u.*,
            (SELECT COUNT(*) FROM connections c WHERE c.user_a = u.id OR c.user_b = u.id) AS connection_count
          FROM users u
          WHERE u.connect_code = ?
        `)
          .bind(code)
          .first<UserRow>();

        if (!target) return json({ error: 'QR card expired or rotated' }, 404);
        if (target.id === actor.id) return json({ error: 'You scanned your own card' }, 400);

        const now = Date.now();
        const [userA, userB] = actor.id < target.id ? [actor.id, target.id] : [target.id, actor.id];
        const connUid = `cn_${randomHex(16)}`;

        await env.DB.prepare(
          'INSERT OR IGNORE INTO connections (connection_uid, user_a, user_b, met_zone_id, created_at) VALUES (?, ?, ?, ?, ?)'
        )
          .bind(connUid, userA, userB, actor.zone_id, now)
          .run();

        await env.DB.prepare('UPDATE users SET last_seen = ? WHERE id = ?')
          .bind(now, actor.id)
          .run();

        return json({ ok: true, connected_user: serializeConnection(target) }, 201);
      }

      // PATCH /api/connections/:targetId/note — Save your private 1-line meeting note
      const noteMatch = pathname.match(/^\/api\/connections\/([a-f0-9]{24})\/note$/);
      if (noteMatch && request.method === 'PATCH') {
        const targetId = noteMatch[1];
        const body = await readJsonBody(request, 2048);
        if (!body) return json({ error: 'Invalid note payload' }, 400);
        const note = cleanText(body.note, 180);

        const [userA, userB] = actor.id < targetId ? [actor.id, targetId] : [targetId, actor.id];
        const edge = await env.DB.prepare(
          'SELECT connection_uid FROM connections WHERE user_a = ? AND user_b = ?'
        )
          .bind(userA, userB)
          .first<{ connection_uid: string }>();
        if (!edge) return json({ error: 'Not connected with this user' }, 403);

        await env.DB.prepare(`
          INSERT INTO connection_notes (owner_user_id, target_user_id, note, updated_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(owner_user_id, target_user_id)
          DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at
        `)
          .bind(actor.id, targetId, note, Date.now())
          .run();

        return json({ ok: true, note });
      }

      // POST /api/pings — Ping ONLY mutual connections
      if (pathname === '/api/pings' && request.method === 'POST') {
        if (!checkRateLimit(`ping:${actor.id}`, 10, 60_000)) {
          return json({ error: 'Slow down on pings' }, 429);
        }
        const body = await readJsonBody(request, 2048);
        if (!body) return json({ error: 'Invalid payload' }, 400);

        const toUserId = cleanText(body.to_user_id, 40);
        const message = cleanText(body.message, 160);
        if (!toUserId || !message || toUserId === actor.id) {
          return json({ error: 'Invalid ping target or message' }, 400);
        }

        const [userA, userB] = actor.id < toUserId ? [actor.id, toUserId] : [toUserId, actor.id];
        const edge = await env.DB.prepare(
          'SELECT connection_uid FROM connections WHERE user_a = ? AND user_b = ?'
        )
          .bind(userA, userB)
          .first<{ connection_uid: string }>();

        if (!edge) {
          return json({ error: 'You can only ping people you have scanned in person.' }, 403);
        }

        await env.DB.prepare(
          'INSERT INTO pings (from_user_id, to_user_id, message, zone_id, created_at) VALUES (?, ?, ?, ?, ?)'
        )
          .bind(actor.id, toUserId, message, actor.zone_id, Date.now())
          .run();

        return json({ ok: true }, 201);
      }

      return json({ error: 'Not found' }, 404);
    } catch (err) {
      console.error('Worker API error:', err);
      return json({ error: 'Internal server error' }, 500);
    }
  },
};
