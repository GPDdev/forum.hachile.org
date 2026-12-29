import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import api from '../index.js';

const origin = 'https://forum.hachile.org';
const home = 'https://home.hachile.org';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  // The forum shares a database with the old Home board.
  db.exec("CREATE TABLE messages (test TEXT); INSERT INTO messages VALUES ('original'); CREATE TABLE rate_limits (test TEXT);");
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  const tickets = new Map();
  const env = {
    DB: {
      prepare(sql) {
        const stmt = db.prepare(sql);
        let args = [];
        return {
          bind(...values) { args = values; return this; },
          first() { return stmt.get(...args); },
          run() { return {meta: stmt.run(...args)}; },
          all() { return {results: stmt.all(...args)}; }
        };
      },
      batch(queries) {
        db.exec('BEGIN');
        try {
          const result = queries.map(query => query.all());
          db.exec('COMMIT');
          return result;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      }
    },
    WRITE_LIMIT: {limit: () => ({success:true})},
    UNIGUN: {
      fetch(url, options) {
        assert.equal(url, 'https://unigun-api.hachile.org/api/forum/redeem');
        const {ticket} = JSON.parse(options.body);
        const user = tickets.get(ticket);
        tickets.delete(ticket);
        return user ? Response.json({user}) : Response.json({}, {status:401});
      }
    }
  };
  function ticket(id = 'example', name = 'UniGun visitor') {
    const key = 'forum-token' + crypto.randomUUID().replaceAll('-', '');
    tickets.set(key, {id, name});
    return key;
  }
  function client() {
    const cookies = new Map();
    return async (route, method = 'GET', data, expected = 200, from = origin, mime = 'application/json') => {
      const headers = new Headers();
      if (from) headers.set('Origin', from);
      if (cookies.size) headers.set('Cookie', [...cookies].map(([k,v])=>k+'='+v).join('; '));
      if (data !== undefined) headers.set('Content-Type', mime);
      const req = new Request('https://forum-api.hachile.org/api/' + route, {
        headers, method, body: data === undefined ? undefined : JSON.stringify(data)
      });
      const res = await api.fetch(req, env);
      const result = method === 'OPTIONS' ? null : await res.json();
      assert.equal(res.status, expected, method + ' ' + route + ': ' + JSON.stringify(result));
      assert.equal(res.headers.get('Cache-Control'), 'no-store');
      for (const line of res.headers.getSetCookie()) {
        assert.match(line, /^__Host-forum-(local|unigun)=/);
        assert.match(line, /Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure/);
        const [key, value] = line.split(';')[0].split('=');
        if (value) cookies.set(key, value);
        else cookies.delete(key);
      }
      if (method === 'OPTIONS') return res.headers;
      return result;
    };
  }
  return {db, client, env, ticket};
}

const post = {board:'home', title:'大家好', body:'今天第一次来。'};

test('public Home imports keep thread IDs, support new activity and honor original deletions', async t => {
  const {db,client}=setup(t);
  db.exec(`DROP TABLE messages;
    CREATE TABLE messages (id TEXT PRIMARY KEY, parent_id TEXT, author TEXT, title TEXT,
      body TEXT, delete_hash TEXT, created_at INTEGER, hidden INTEGER DEFAULT 0);`);
  const script=readFileSync(new URL('../import-home.sql',import.meta.url),'utf8');
  const [id,reply,hidden,orphan,hiddenReply]=Array.from({length:5},()=>crypto.randomUUID());
  const insert=db.prepare("INSERT INTO messages VALUES (?,?,'旧昵称',?,'原文','private',1700000000,?)");
  insert.run(id,null,'原题',0);
  insert.run(reply,id,null,0);
  insert.run(hidden,null,'不可见',1);
  insert.run(orphan,hidden,null,0);
  insert.run(hiddenReply,id,null,1);
  db.exec(script);
  const c=client();
  const read=async()=>c('threads?board=home&exclude=system','GET',undefined,200,home);
  const list=await read();
  assert.equal(list.total,1);
  const [row]=list.threads;
  assert.equal(row.id,id);
  assert.equal(row.createdAt,1700000000);
  assert.equal(row.authorType,'archive');
  assert.equal(row.author,'旧昵称');
  assert.equal(row.title,'原题');
  assert.equal(row.body,'原文');
  assert.equal(row.replyCount,1);
  assert(!JSON.stringify(list).includes('private'));
  const path='threads/'+id;
  await c('session','POST',{name:'旧昵称'});
  assert.equal((await c(path)).thread.mine,false);
  await c('messages/'+id,'DELETE',undefined,403);
  await c('messages/'+id+'/like','PUT',{liked:true});
  await c(path+'/replies','POST',{body:'新回复'},201);
  db.exec(script);
  const result=await c(path);
  assert.equal(result.replies.length,2);
  assert.equal(result.replies[0].id,reply);
  assert.equal(result.thread.likeCount,1);
  assert.equal((await read()).total,1);
  db.prepare("UPDATE messages SET hidden=1, author='', body='', title=NULL WHERE id=?").run(id);
  db.prepare("DELETE FROM messages WHERE id=?").run(reply);
  db.exec(script);
  assert.equal((await read()).total,0);
  const redacted=await c(path);
  assert.equal(redacted.thread.deleted,true);
  assert.equal(redacted.replies[0].deleted,true);
  assert.equal(redacted.replies[1].body,'新回复');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM forum_likes').get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM forum_messages WHERE actor LIKE 'home:%' AND (body<>'' OR author<>'' OR title IS NOT NULL)").get().n,0);
});

test('read-only Home preview, public guides and isolated browser credentials', async t => {
  const {client,db} = setup(t);
  const c = client();
  const preflight = await c('threads','OPTIONS',undefined,204);
  assert.equal(preflight.get('access-control-allow-origin'), origin);
  assert.equal(preflight.get('access-control-allow-credentials'), 'true');
  const homePreflight = await c('threads','OPTIONS',undefined,204,home);
  assert.equal(homePreflight.get('access-control-allow-methods'),'GET');
  assert.equal(homePreflight.get('access-control-allow-credentials'),null);
  assert.deepEqual(await c('session'),{user:null,localName:null});
  const list = await c('threads','GET',undefined,200,null);
  assert.equal(list.total,4);
  assert.deepEqual(list.counts,{home:1,chat:1,links:1,feedback:1});
  assert.ok(list.threads.every(x=>x.authorType==='system' && !x.mine && !x.liked && !x.likeCount && !x.replyCount));
  await c('threads','POST',post,403,home);
  await c('session','POST',{name:'X'},403,'https://hostile.example');
  await c('threads','POST',post,401);
  await c('session','POST',{name:'Hachile Forum'});
  await c('messages/'+list.threads[0].id, 'DELETE', undefined,403);
  const {id} = await c('threads','POST',{...post, authorType:'system'},201);
  const preview = await c('threads?board=home&sort=new&limit=3&exclude=system','GET',undefined,200,home);
  assert.equal(preview.threads.length,1);
  const row = preview.threads[0];
  assert.equal(row.id,id);
  assert.equal(row.authorType,'local');
  assert.equal(row.mine,false);
  assert.ok(!('actor' in row));
  assert.equal((await c('session','GET',undefined,200,home)).user,null);
  assert.equal((await c('threads?mine=1')).total,1);
  assert.equal(db.prepare('SELECT test FROM messages').get().test,'original');
  assert.equal(db.prepare('SELECT count(*) AS n FROM rate_limits').get().n,0);
});

test('local ownership, limits, pagination, likes and redacted tombstones', async t => {
  const {client} = setup(t);
  const a=client(), b=client();
  await a('session','POST',{name:'张三'});
  await b('session','POST',{name:'张三'});
  const {id}=await a('threads','POST',post,201);
  await a('threads','POST',post,429);
  const thread='threads/'+id;
  const {id:reply}=await b(thread+'/replies','POST',{body:'谢谢'},201);
  await b(thread+'/replies','POST',{body:'再见'},429);
  await a(thread+'/replies','POST',{body:'欢迎'},201);
  assert.equal((await a(thread+'?limit=1')).hasMore,true);
  assert.equal((await a(thread+'?offset=1')).replies.length,1);
  await a('threads/'+reply+'/replies','POST',{body:'不得嵌套'},404);
  for (const msg of [id,reply]) {
    const path='messages/'+msg+'/like';
    for (let i=0;i<2;i++) assert.deepEqual(await a(path,'PUT',{liked:true}),{liked:true,likeCount:1});
    assert.deepEqual(await b(path,'PUT',{liked:true}),{liked:true,likeCount:2});
    assert.deepEqual(await b(path,'PUT',{liked:false}),{liked:false,likeCount:1});
  }
  assert.equal((await a('threads?sort=hot')).threads[0].id,id);
  assert.equal((await a('threads?sort=active')).threads[0].replyCount,2);
  assert.equal((await a(thread)).replies[0].liked,true);
  assert.equal((await b(thread)).thread.mine,false);
  await b('messages/'+id,'DELETE',undefined,403);
  await a('messages/'+reply,'DELETE',undefined,403);
  await a('session','POST',{name:'重命名'});
  assert.equal((await a(thread)).thread.author,'张三');
  assert.ok((await a(thread)).thread.mine);
  await b('messages/'+reply,'DELETE');
  assert.equal((await a(thread)).thread.replyCount,1);
  assert.ok((await a(thread)).replies[0].deleted);
  await a('messages/'+id,'DELETE');
  const deleted=await a(thread);
  assert.equal(deleted.thread.deleted,true);
  assert.equal(deleted.thread.body,'');
  assert.equal(deleted.thread.author,'');
  assert.equal(deleted.thread.likeCount,0);
  assert.equal(deleted.replies[1].body,'欢迎');
  assert.equal((await a('threads?mine=1')).total,0);
  await a('messages/'+id+'/like','PUT',{liked:true},404);
  await a(thread+'/replies','POST',{body:'无效'},404);
});

for (const type of ['local','unigun']) {
  test(type + ' authors can delete old threads with replies, even after changing names', async t => {
    const {client, db, ticket}=setup(t);
    const author=client(), other=client();
    const credentials=(id,name='同名')=>type==='unigun'?{ticket:ticket(id,name)}:{};
    const login=(user,id,name='同名')=>user('session','POST',{name,...credentials(id,name)});
    await login(author,'author');
    await login(other,'other');
    const {id}=await author('threads','POST',{...post,...credentials('author')},201);
    db.prepare('UPDATE forum_messages SET created_at=1700000000 WHERE id=?').run(id);
    const thread='threads/'+id, message='messages/'+id;
    const {id:reply}=await other(thread+'/replies','POST',{body:'保留这条回复',...credentials('other')},201);
    assert.equal((await other('threads?mine=1')).total,0);
    assert.equal((await other(thread)).thread.mine,false);
    await other(message,'DELETE',credentials('other'),403);

    const returning=type==='unigun'?client():author;
    if(type==='unigun'){
      db.exec("UPDATE forum_sessions SET expires=0 WHERE type='unigun'");
      await author(message,'DELETE',{},401);
    }
    await login(returning,'author','新昵称');
    const {threads}=await returning('threads?mine=1');
    assert.equal(threads[0].id,id);
    assert.equal(threads[0].mine,true);
    assert.equal(threads[0].replyCount,1);
    await returning('messages/'+reply,'DELETE',credentials('author'),403);
    await returning(message,'DELETE',credentials('author'));
    assert.equal((await returning('threads?mine=1')).total,0);
    const detail=await returning(thread);
    assert.equal(detail.thread.deleted,true);
    assert.equal(detail.replies[0].body,'保留这条回复');
    await login(other,'other');
    await other('messages/'+reply,'DELETE',credentials('other'));
    assert.equal((await returning(thread)).replies[0].deleted,true);
  });
}

test('UniGun requires a new ticket for each write and restores the prior local identity', async t => {
  const {client,ticket,db}=setup(t);
  const a=client(), b=client();
  await a('session','POST',{name:'local'});
  const {id:local}=await a('threads','POST',post,201);
  const token=ticket();
  const profile = await a('session','POST',{ticket:token});
  assert.deepEqual(profile,{user:{name:'UniGun visitor',type:'unigun'},localName:'local'});
  await a('threads','POST',{...post,ticket:token},401);
  await a('threads','POST',{...post,ticket:ticket('wrong')},401);
  await a('threads','POST',post,401);
  const {id}=await a('threads','POST',{...post,ticket:ticket()},201);
  const thread='threads/'+id;
  assert.equal((await a(thread)).thread.authorType,'unigun');
  assert.ok(!JSON.stringify(await a(thread)).includes('example'));
  await a(thread+'/replies','POST',{body:'test'},401);
  await a('messages/'+id+'/like','PUT',{liked:true},401);
  await a('messages/'+id,'DELETE',{},401);
  await b('session','POST',{ticket:ticket()});
  assert.ok((await b(thread)).thread.mine);
  await b(thread+'/replies','POST',{body:'test',ticket:ticket()},201);
  await b('messages/'+id+'/like','PUT',{liked:true,ticket:ticket()});
  assert.equal((await a(thread)).thread.likeCount,1);
  await b('messages/'+id,'DELETE',{ticket:ticket()});
  const restored=await a('session','DELETE');
  assert.equal(restored.user.type,'local');
  assert.ok((await a('threads/'+local)).thread.mine);
  db.exec("UPDATE forum_sessions SET expires = 0 WHERE type = 'unigun'");
  assert.equal((await b('session')).user,null);
  await a('messages/'+local,'DELETE',{ticket:ticket()},401);
});

test('validates public fields, filter syntax and rate limit responses', async t => {
  const {client,env}=setup(t);
  const a=client(), b=client();
  await a('session','POST',{name:' '},400);
  await a('session','POST',{name:'x'},400,origin,'text/plain');
  await a('session','POST',{name:'x'});
  await a('threads','POST',{...post,board:'other'},400);
  await a('threads','POST',{...post,body:'x'.repeat(4001)},400);
  await a('threads','POST',{...post,body:'x'.repeat(33000)},413);
  for (const url of ['javascript:void(0)','http://example.org','https://u:p@example.org','not a url']) {
    assert.equal((await a('threads','POST',{...post,board:'links',url},400)).error,'invalid_url');
  }
  await a('threads','POST',{...post,title:'Test 100%_case',board:'links',url:'https://www.example.org'},201);
  const links=await a('threads?board=links&q=TEST%20100%25_');
  assert.equal(links.total,1);
  assert.equal(links.threads[0].url,'https://www.example.org/');
  await b('session','POST',{name:'y'});
  await b('threads','POST',{...post,board:'feedback',site:'hachile.org.evil.com'},400);
  await b('threads','POST',{...post,board:'feedback',site:'BLOG.hachile.org'},201);
  assert.equal((await b('threads?site=blog.hachile.org')).total,1);
  await b('threads?limit=-1','GET',undefined,400);
  await b('threads?sort=bad','GET',undefined,400);
  env.WRITE_LIMIT.limit=()=>({success:false});
  await b('session','DELETE',undefined,429);
});
