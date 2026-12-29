const FORUM = 'https://forum.hachile.org';
const HOME = 'https://home.hachile.org';
const BOARDS = ['home', 'links', 'feedback', 'chat'];
const encoder = new TextEncoder();
const now = () => Math.floor(Date.now() / 1000);

class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}
function check(value, status = 400, code = 'invalid_fields') {
  if (!value) throw new ApiError(status, code);
}

async function readBody(request) {
  if (request.method === 'DELETE' && !request.body) return {};
  const max = 32768;
  check(/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '') &&
    request.body && Number(request.headers.get('Content-Length')) <= max, 400, 'invalid_json');
  const reader = request.body.getReader();
  const bytes = new Uint8Array(max);
  let length = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    if (length + value.length > max) {
      await reader.cancel();
      throw new ApiError(413, 'invalid_json');
    }
    bytes.set(value, length);
    length += value.length;
  }
  let result;
  try {
    result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    throw new ApiError(400, 'invalid_json');
  }
  check(result && typeof result === 'object' && !Array.isArray(result), 400, 'invalid_json');
  return result;
}

function text(value, min, max, error = 'invalid_fields', multiline = false) {
  check(typeof value === 'string', 400, error);
  const normalized = value.normalize('NFC').replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim();
  const result = multiline ? normalized : normalized.replace(/\s+/g, ' ');
  check(result.length >= min && result.length <= max, 400, error);
  return result;
}

function website(value) {
  const site = text(value, 1, 253, 'invalid_site').toLowerCase();
  check(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*hachile\.org$/.test(site), 400, 'invalid_site');
  return site;
}

function link(value) {
  const raw = text(value, 1, 512, 'invalid_url');
  check(/^https:\/\/[^\/\s\\]/i.test(raw), 400, 'invalid_url');
  let url;
  try { url = new URL(raw); } catch { throw new ApiError(400, 'invalid_url'); }
  check(!url.username && !url.password && url.href.length <= 512, 400, 'invalid_url');
  return url.href;
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function hash(value) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

function cookieJar(request, headers, local) {
  const prefix = local ? 'forum-' : '__Host-forum-';
  const values = new Map((request.headers.get('Cookie') || '').split(';')
    .map(pair => pair.trim().split('=')));
  return {
    async get(type) {
      const token = values.get(prefix + type);
      if (!/^[a-f0-9]{64}$/.test(token || '')) return null;
      return hash(type + ':' + token);
    },
    set(type, token, age) {
      headers.append('Set-Cookie', prefix + type + '=' + token +
        '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + (local ? '' : '; Secure'));
    }
  };
}

async function identity(db, jar) {
  const [browserHash, uniHash] = await Promise.all([jar.get('local'), jar.get('unigun')]);
  if (!browserHash && !uniHash) return {};
  const rows = await db.prepare('SELECT * FROM forum_sessions WHERE token_hash IN (?, ?) AND expires > ?')
    .bind(browserHash, uniHash, now()).all();
  const local = rows.results.find(row => row.type === 'local');
  const uni = rows.results.find(row => row.type === 'unigun');
  return {local, uni, user: uni || local};
}

function profile({user, local}) {
  return {user: user ? {name: user.name, type: user.type} : null, localName: local?.name ?? null};
}

// A UniGun ticket is valid for one operation only, even if a forum cookie exists.
async function redeem(env, ticket) {
  check(typeof ticket === 'string' && /^[\w-]{43}$/.test(ticket), 401, 'unigun_required');
  let response;
  try {
    response = await env.UNIGUN.fetch('https://unigun-api.hachile.org/api/forum/redeem', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ticket})
    });
  } catch {
    throw new ApiError(503, 'unigun_unavailable');
  }
  check(response.status < 500, 503, 'unigun_unavailable');
  check(response.ok, 401, 'unigun_required');
  const {user} = await response.json();
  check(user?.id && typeof user.id === 'string', 401, 'unigun_required');
  return {type: 'unigun', actor: await hash('account:' + user.id), name: text(user.name, 1, 24, 'invalid_name')};
}

async function changeSession(env, jar, auth, body, logout) {
  const db = env.DB;
  const actions = [db.prepare('DELETE FROM forum_sessions WHERE expires <= ?').bind(now())];
  if (auth.uni) {
    actions.push(db.prepare('DELETE FROM forum_sessions WHERE token_hash = ?').bind(auth.uni.token_hash));
  }
  let token, age, user = auth.local;
  if (!logout && 'ticket' in body) {
    user = await redeem(env, body.ticket);
    age = 86400;
  } else if (!logout && 'name' in body) {
    const name = text(body.name, 1, 24, 'invalid_name');
    user = {type: 'local', actor: auth.local?.actor || crypto.randomUUID(), name};
    age = 365 * 86400;
    if (auth.local) {
      actions.push(db.prepare('DELETE FROM forum_sessions WHERE token_hash = ?').bind(auth.local.token_hash));
    }
  } else if (!logout) {
    check(user, 401, 'unauthorized');
  }
  if (age) {
    token = hex(crypto.getRandomValues(new Uint8Array(32)));
    const key = await hash(user.type + ':' + token);
    actions.push(db.prepare('INSERT INTO forum_sessions(token_hash,actor,type,name,expires) VALUES(?,?,?,?,?)')
      .bind(key, user.actor, user.type, user.name, now() + age));
  }
  await db.batch(actions);
  if (user?.type !== 'unigun') jar.set('unigun', '', 0);
  if (age) jar.set(user.type, token, age);
  return profile({user, local: user?.type === 'local' ? user : auth.local});
}

// Bind the requesting actor to the private flags. Actor and token columns never leave D1.
const projection = `
  SELECT m.id, m.parent_id AS parentId, m.board, m.title, m.body, m.site, m.url,
         m.author, CASE WHEN m.actor = 'home:' || m.id THEN 'archive' ELSE m.author_type END AS authorType,
         m.created_at AS createdAt, m.deleted,
         (m.actor = ? AND m.deleted = 0) AS mine,
         EXISTS (SELECT 1 FROM forum_likes WHERE message_id = m.id AND actor = ?) AS liked,
         (SELECT count(*) FROM forum_likes WHERE message_id = m.id) AS likeCount,
         (SELECT count(*) FROM forum_messages WHERE parent_id = m.id AND deleted = 0) AS replyCount,
         coalesce((SELECT max(created_at) FROM forum_messages
                   WHERE parent_id = m.id AND deleted = 0), m.created_at) AS updatedAt
    FROM forum_messages m`;

function visible(row) {
  const {id, board, parentId, createdAt, replyCount, updatedAt} = row;
  if (row.deleted) return {id, board, parentId, createdAt, updatedAt, replyCount, deleted: true,
    author: '', authorType: null, title: '', body: '', url: null, site: null, likeCount: 0, mine: false, liked: false};
  return {...row, deleted: false, mine: !!row.mine, liked: !!row.liked};
}

function number(query, key, fallback, min, max) {
  if (!query.has(key)) return fallback;
  const raw = query.get(key);
  const n = Number(raw);
  check(/^\d+$/.test(raw) && n >= min && n <= max);
  return n;
}

async function listThreads(db, user, query) {
  const actor = user?.actor || '';
  const conditions = ['m.parent_id IS NULL', 'm.deleted = 0'];
  const args = [];
  const board = query.get('board');
  if (board) {
    check(BOARDS.includes(board));
    conditions.push('m.board = ?');
    args.push(board);
  }
  if (query.get('exclude') === 'system') conditions.push("m.author_type != 'system'");
  if (query.get('mine') === '1') {
    check(user, 401, 'unauthorized');
    conditions.push('m.actor = ?');
    args.push(actor);
  }
  if (query.get('site')) {
    conditions.push('m.site = ?');
    args.push(website(query.get('site')));
  }
  const q = text(query.get('q') || '', 0, 100);
  if (q) {
    conditions.push("instr(lower(m.title || ' ' || m.body || ' ' || m.author || ' ' || coalesce(m.site,'') || ' ' || coalesce(m.url,'')), lower(?)) > 0");
    args.push(q);
  }
  const sort = query.get('sort') || 'active';
  check(['new', 'hot', 'active'].includes(sort));
  const order = {
    new: 'm.created_at DESC',
    active: 'updatedAt DESC, m.created_at DESC',
    hot: 'likeCount DESC, replyCount DESC, updatedAt DESC'
  }[sort];
  const limit = number(query, 'limit', 20, 1, 50);
  const offset = number(query, 'offset', 0, 0, 1000000);
  const where = conditions.join(' AND ');
  const [page, total, boards] = await db.batch([
    db.prepare(projection + ' WHERE ' + where + ' ORDER BY ' + order + ', m.rowid DESC LIMIT ? OFFSET ?')
      .bind(actor, actor, ...args, limit, offset),
    db.prepare('SELECT count(*) AS total FROM forum_messages m WHERE ' + where).bind(...args),
    db.prepare('SELECT board, count(*) AS total FROM forum_messages WHERE parent_id IS NULL AND deleted = 0 GROUP BY board')
  ]);
  const counts = Object.fromEntries(BOARDS.map(board => [board, 0]));
  for (const row of boards.results) counts[row.board] = row.total;
  return {threads: page.results.map(visible), total: total.results[0].total, counts};
}

async function getThread(db, user, id, query) {
  const actor = user?.actor || '';
  const limit = number(query, 'limit', 100, 1, 200);
  const offset = number(query, 'offset', 0, 0, 1000000);
  const [roots, replies] = await db.batch([
    db.prepare(projection + ' WHERE m.id = ? AND m.parent_id IS NULL').bind(actor, actor, id),
    db.prepare(projection + ' WHERE m.parent_id = ? ORDER BY m.created_at, m.rowid LIMIT ? OFFSET ?')
      .bind(actor, actor, id, limit + 1, offset)
  ]);
  check(roots.results.length, 404, 'not_found');
  return {thread: visible(roots.results[0]), replies: replies.results.slice(0, limit).map(visible),
    hasMore: replies.results.length > limit};
}

async function createMessage(db, user, data, parentId) {
  let {board} = data;
  const title = parentId ? null : text(data.title, 2, 100);
  const body = parentId ? text(data.body, 1, 2000, 'invalid_fields', true) : text(data.body, 2, 4000, 'invalid_fields', true);
  if (parentId) {
    const root = await db.prepare('SELECT board FROM forum_messages WHERE id = ? AND parent_id IS NULL AND deleted = 0')
      .bind(parentId).first();
    check(root, 404, 'not_found');
    board = root.board;
  }
  check(BOARDS.includes(board));
  const site = !parentId && board === 'feedback' ? website(data.site) : null;
  const url = !parentId && board === 'links' ? link(data.url) : null;
  const id = crypto.randomUUID();
  const at = now();
  // Check the posting interval in the INSERT itself, including recently removed posts.
  const result = await db.prepare(`
    INSERT INTO forum_messages(id,parent_id,board,actor,author_type,author,title,body,site,url,created_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?
    WHERE NOT EXISTS (SELECT 1 FROM forum_messages WHERE actor = ? AND created_at > ?
                       AND (parent_id IS NULL) = ?)
      AND (? IS NULL OR EXISTS (SELECT 1 FROM forum_messages WHERE id = ? AND deleted = 0 AND parent_id IS NULL))
  `).bind(id, parentId, board, user.actor, user.type, user.name, title, body, site, url, at,
    user.actor, at - (parentId ? 3 : 10), parentId ? 0 : 1, parentId, parentId).run();
  check(result.meta.changes === 1, 429, 'rate_limited');
  return {id};
}

async function like(db, user, id, liked) {
  check(typeof liked === 'boolean');
  const [_, count] = await db.batch([
    liked
      ? db.prepare('INSERT OR IGNORE INTO forum_likes(message_id, actor) SELECT id, ? FROM forum_messages WHERE id = ? AND deleted = 0')
        .bind(user.actor, id)
      : db.prepare('DELETE FROM forum_likes WHERE actor = ? AND message_id = ?').bind(user.actor, id),
    db.prepare('SELECT (SELECT COUNT(*) FROM forum_likes WHERE message_id = m.id) AS total FROM forum_messages m WHERE m.id = ? AND deleted = 0')
      .bind(id)
  ]);
  check(count.results.length, 404, 'not_found');
  return {liked, likeCount: count.results[0].total};
}

async function remove(db, user, id) {
  const owner = await db.prepare('SELECT actor FROM forum_messages WHERE id = ? AND deleted = 0').bind(id).first();
  check(owner, 404, 'not_found');
  check(owner.actor === user.actor, 403, 'forbidden');
  await db.batch([
    db.prepare("UPDATE forum_messages SET deleted = 1, author = '', title = NULL, body = '', site = NULL, url = NULL WHERE id = ? AND actor = ?")
      .bind(id, user.actor),
    db.prepare('DELETE FROM forum_likes WHERE message_id = ?').bind(id)
  ]);
  return {ok: true};
}

export default {
  async fetch(request, env) {
    const headers = new Headers({
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin'
    });
    const send = (data, status = 200) => Response.json(data, {status, headers});
    try {
      const local = env.LOCAL === 'yes';
      const origin = request.headers.get('Origin');
      const trusted = local
        ? ['http://localhost:18805', 'http://127.0.0.1:18805'].includes(origin)
        : origin === FORUM;
      const method = request.method;
      check(trusted || ((!origin || origin === HOME) && ['GET','OPTIONS'].includes(method)), 403, 'forbidden');
      if (origin) headers.set('Access-Control-Allow-Origin', origin);
      if (trusted) headers.set('Access-Control-Allow-Credentials', 'true');
      if (method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', trusted ? 'GET, POST, PUT, DELETE' : 'GET');
        headers.set('Access-Control-Allow-Headers', 'Content-Type');
        headers.set('Access-Control-Max-Age', '600');
        return new Response(null, {status: 204, headers});
      }

      const {pathname, searchParams} = new URL(request.url);
      const threads = pathname === '/api/threads';
      const session = pathname === '/api/session';
      const detail = pathname.match(/^\/api\/threads\/([a-f0-9-]{36})(\/replies)?$/);
      const message = pathname.match(/^\/api\/messages\/([a-f0-9-]{36})(\/like)?$/);
      check(threads || session || detail || message, 404, 'not_found');
      if (method !== 'GET') {
        const key = request.headers.get('CF-Connecting-IP') || 'local';
        if (!local || env.WRITE_LIMIT) check((await env.WRITE_LIMIT.limit({key})).success, 429, 'rate_limited');
      }
      const jar = cookieJar(request, headers, local);
      const auth = trusted ? await identity(env.DB, jar) : {};
      if (method === 'GET') {
        if (session) return send(profile(auth));
        if (threads) return send(await listThreads(env.DB, auth.user, searchParams));
        if (detail && !detail[2]) return send(await getThread(env.DB, auth.user, detail[1], searchParams));
        throw new ApiError(404, 'not_found');
      }

      const body = await readBody(request);
      if (session && ['POST','DELETE'].includes(method)) {
        return send(await changeSession(env, jar, auth, body, method === 'DELETE'));
      }
      let {user} = auth;
      check(user, 401, 'unauthorized');
      if (user.type === 'unigun') {
        const current = await redeem(env, body.ticket);
        check(current.actor === user.actor, 401, 'unigun_required');
        user = current;
      } else {
        // Never silently post as the local identity if a UniGun session expired.
        check(!body.ticket, 401, 'unigun_required');
      }
      if (method === 'POST' && (threads || detail?.[2])) {
        return send(await createMessage(env.DB, user, body, detail?.[1] || null), 201);
      }
      if (method === 'PUT' && message?.[2]) return send(await like(env.DB, user, message[1], body.liked));
      if (method === 'DELETE' && message && !message[2]) return send(await remove(env.DB, user, message[1]));
      throw new ApiError(404, 'not_found');
    } catch (error) {
      if (error instanceof ApiError) return send({error: error.message}, error.status);
      // Request bodies and database records may contain personal information.
      console.error('Forum request failed', error.name);
      return send({error: 'server_error'}, 500);
    }
  }
};
