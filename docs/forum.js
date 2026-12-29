import './sky.js';

const $ = selector => document.querySelector(selector);
const local = ['localhost','127.0.0.1'].includes(location.hostname);
const API = local ? `http://${location.hostname}:18806/api` : 'https://forum-api.hachile.org/api';
const UNI = local ? 'http://localhost:18787' : 'https://unigun.hachile.org';
const UNI_API = local ? UNI + '/api' : 'https://unigun-api.hachile.org/api';
const boards = {
  home: ['主页留言','mail','想对 Gunpowder 说点什么？'],
  links: ['友链申请','chain','写下网站名，并在正文介绍你的网站。'],
  feedback: ['站点反馈','flag','写下遇到问题的步骤、预期结果和实际现象。'],
  chat: ['自由讨论','chat','分享项目、校园生活或想讨论的问题。']
};
const icons = {
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  house:'m3 10 9-7 9 7v11h-6v-7H9v7H3z',
  mail:'M2.5 5h19v14h-19zM3 6l9 7 9-7',
  chain:'m9 15 6-6m-6 0 5-5a4.25 4.25 0 0 1 6 6l-5 5m0 0-5 5a4.25 4.25 0 1 1-6-6l5-5',
  flag:'M5 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0',
  chat:'M5 4h14q2 0 2 2v10q0 2-2 2H9l-6 4V6q0-2 2-2Zm2 6h10M7 14h5',
  person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2q0-5 8-5t8 5v2',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  plus:'M12 4v16m-8-8h16',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  back:'M20 12H4l7-7m-7 7 7 7',cross:'m6 6 12 12M6 18 18 6',
  heart:'M12 21C7 16 2 13 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-5 8-10 13Z',
  reply:'M4 17a9 8 0 1 1 4 3l-6 1z',
  refresh:'M20 9A8.5 8.5 0 1 0 20 16M20 4v5h-5',
  copy:'M8 8h12v13H8zM5 16H3V3h12v2',
  pulse:'M2 12h5l3-8 5 16 3-8h4',
  moon:'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  sun:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon));
const esc = x => String(x ?? '').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const feed=$('#feed'), modal=$('#modal'), account=$('#account');
const localState = (key,value) => {
  try {
    if(value===undefined) return sessionStorage.getItem(key);
    if(value===null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key,value);
  } catch {}
};
const errors = {
  unauthorized:'请先选择身份。',unigun_required:'UniGun 授权已失效或账号已变更，请重新登录。',
  unigun_unavailable:'暂时无法连接 UniGun，请稍后重试。',forbidden:'当前身份没有操作权限。',
  invalid_url:'请填写不含账号密码的 HTTPS 网址。',invalid_site:'请输入 hachile.org 或它的子域名。',
  invalid_name:'请填写 1 至 24 个字符的昵称。',invalid_fields:'请检查输入长度，不能只填空格。',
  rate_limited:'操作过于频繁，请稍后再试。',not_found:'找不到这条内容，可能已被删除。'
};
let auth={user:null}, requestId=0, timer, counts=null, activeBoard, previousList='#/';
function notify(text){
  const t=$('#toast');t.textContent=text;t.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,3200);
}
function errorText(e){return errors[e.message] || '暂时无法连接论坛，请稍后重试。'}
async function request(path, method='GET', body, base=API){
  const options={method,credentials:'include',signal:AbortSignal.timeout(14000)};
  if(body){options.headers={'Content-Type':'application/json'};options.body=JSON.stringify(body);}
  const response=await fetch(base+path, options);
  const data=await response.json();
  if(!response.ok)throw Error(data.error || 'server_error');
  return data;
}
async function ticket(){
  try{
    const {user}=await request('/session','POST',{},UNI_API);
    if(!user)throw Error('unigun_required');
    const data=await request('/forum/ticket','POST',{user:user.id},UNI_API);
    if(!data.ticket)throw Error('unigun_required');
    return data.ticket;
  }catch{throw Error('unigun_required');}
}
async function write(path,method,fields){
  if(auth.user?.type==='unigun')fields.ticket=await ticket();
  return request(path,method,fields);
}
function showUser(){
  account.innerHTML=auth.user?`${icon('person')}<b>${esc(auth.user.name)}</b>`:`${icon('person')}登录`;
  account.title=auth.user?'切换身份':'登录或创建本机身份';
}
function pop(title,content){
  modal.innerHTML=`<div class="row"><h2 id="dialog-heading">${esc(title)}</h2><button class="round" data-close aria-label="关闭">${icon('cross')}</button></div>${content}<div class="error" role="alert"></div>`;
  modal.setAttribute('aria-labelledby','dialog-heading');
  modal.querySelector('[data-close]').onclick=()=>modal.close();
  if(!modal.open)modal.showModal();
}
function login(message=''){
  const {user,localName}=auth;
  const connected=user?.type==='unigun';
  pop(user?'管理身份':'选择发帖身份',`
    ${message?`<p>${esc(message)}</p>`:''}
    ${user?`<p>当前使用 ${connected?'UniGun 账号':'本机身份'} <b>${esc(user.name)}</b></p><a class="quiet" href="#/mine">我的帖子</a>`:''}
    <a class="primary" id="unigun" href="${UNI}/?connect=forum">使用 UniGun 登录</a>
    <p>通过 UniGun 授权，可在不同设备上管理自己的帖子。</p>
    ${connected?`<button id="logout" class="quiet">退出论坛的 UniGun 登录${localName?'并切回本机身份':''}</button>`:''}
    <hr><form id="nickname"><label>本机昵称<input name="name" maxlength="24" autocomplete="nickname" value="${esc(localName)}" placeholder="怎么称呼你？" required></label>
    <p>凭据保存在当前浏览器。清除网站数据后将无法管理原来的帖子和回复。昵称可能重名。</p>
    <button class="primary">${localName?(connected?'切回本机身份':'更新本机昵称'):'使用本机身份'}</button></form>
    <a class="quiet" href="#/guide">社区指南与隐私说明</a>`);
  $('#unigun').onclick=()=>localState('forum-return',location.hash||'#/');
  modal.querySelectorAll('a[href^="#"]').forEach(a=>a.onclick=()=>modal.close());
  async function change(btn,method,body){
    btn.disabled=true;
    try{
      auth=await request('/session',method,body);showUser();modal.close();await render(false);
      notify(auth.user?'当前身份为 '+auth.user.name:'已退出论坛登录');
    }catch(e){modal.querySelector('.error').textContent=errorText(e);}
    finally{btn.disabled=false;}
  }
  $('#nickname').onsubmit=e=>{
    e.preventDefault();change(e.submitter,'POST',{name:e.target.elements.name.value.trim()});
  };
  if(connected)$('#logout').onclick=e=>change(e.currentTarget,'DELETE');
}
account.onclick=()=>login();
function setTheme(theme){
  document.documentElement.dataset.theme=theme;
  $('#theme').innerHTML=icon(theme==='dark'?'sun':'moon');
  document.querySelector('meta[name="theme-color"]').content=theme==='dark'?'#101322':'#f5f6fa';
}
setTheme(document.documentElement.dataset.theme||'light');
$('#theme').onclick=()=>{
  const value=document.documentElement.dataset.theme==='dark'?'light':'dark';
  setTheme(value);try{localStorage.setItem('forum-theme',value);}catch{}
};
function date(time){
  const d=new Date(time*1000), mins=Math.max(0,Math.floor((Date.now()-d)/60000));
  const label=mins<1?'刚刚':mins<60?`${mins} 分钟前`:mins<1440?`${Math.floor(mins/60)} 小时前`:d.toLocaleDateString('zh-CN');
  return `<time datetime="${d.toISOString()}" title="${d.toLocaleString('zh-CN')}">${label}</time>`;
}
function avatar(m){
  if(m.authorType==='system')return '<span class="avatar"><img src="./mark.svg" alt=""></span>';
  return `<span class="avatar" aria-hidden="true" style="--hue:${(m.author.codePointAt(0)||0)*47%360}">${esc([...m.author][0]||'–')}</span>`;
}
function meta(m,latest=false){
  const time=latest?m.updatedAt||m.createdAt:m.createdAt;
  const label={system:'站务',unigun:'UniGun',local:'本机',archive:'旧留言'}[m.authorType]||'';
  return `<div class="meta"><b>${esc(m.author)}</b><em>${label}</em>${date(time)}</div>`;
}
function tag(id){
  return `<a href="#/board/${id}" class="tag" data-board="${id}">${icon(boards[id][1])}${boards[id][0]}</a>`;
}
const likeButton=m=>`<button class="action" data-like="${m.id}" aria-pressed="${m.liked}" aria-label="${m.liked?'取消点赞':'点赞'}">${icon('heart')}<span>${m.likeCount}</span></button>`;
function deleteButton(m){
  if(!m.mine||m.deleted)return '';
  const label=m.parentId?'删除回复':'删除主题《'+m.title+'》';
  return `<button class="action danger" data-delete="${m.id}" aria-label="${esc(label)}">删除</button>`;
}
function topic(m){
  const url='#/thread/'+m.id;
  return `<article class="topic">${avatar(m)}<div>${meta(m,true)}
   <a class="topic-title" href="${url}">${esc(m.title)}</a>
   <a class="topic-copy" href="${url}">${esc(m.body)}</a>
   <div class="row">${tag(m.board)}${m.site?`<span class="label">${esc(m.site)}</span>`:''}
   <span class="spacer"></span>${likeButton(m)}<a class="action" href="${url}" aria-label="${m.replyCount} 条回复">${icon('reply')}${m.replyCount}</a>${deleteButton(m)}</div>
   </div></article>`;
}
function nav(current){
  const items=[['',['全部主题','grid']],...Object.entries(boards)];
  $('#boards').innerHTML=items.map(([key,[title,symbol]])=>{
    const n=!counts?undefined:key?counts[key]:Object.values(counts).reduce((a,b)=>a+b,0);
    return `<a href="${key?'#/board/'+key:'#/'}" data-board="${key}" ${key===current?'aria-current="page"':''}>${icon(symbol)}${title}<small>${Number.isInteger(n)?n:''}</small></a>`;
  }).join('');
  $('.new').href='#/new/'+(current||'chat');
}
const sites = ['hachile.org', ...'forum home site friends blog dev research tools ai 3 unigun campus chat 1 2 cv news ideas build bench tjsim terminal os tap mail status groups graph vote tjai jstar muscle team tjfood opp lost club bot cloudsdale tj events relay room maywind tjwild ghc museum old'.split(' ').map(n=>n+'.hachile.org')];
function empty(title,text,button=''){
  return `<div class="empty"><h2>${esc(title)}</h2>${esc(text)}${button}</div>`;
}
function listing(data,{board,params,mine,path}){
  const sort=params.get('sort')||'active', q=params.get('q'), site=params.get('site');
  const page=Number(params.get('page'))||1;
  function url(replacements){
    const s=new URLSearchParams(params);
    for(const [key,v] of Object.entries(replacements))v?s.set(key,v):s.delete(key);
    return '#/'+path+(s.size?'?'+s:'');
  }
  const heading=q?`搜索「${esc(q)}」`:mine?'我的帖子':boards[board]?.[0];
  const filters=board==='feedback'?`<select aria-label="按站点筛选" id="site-filter"><option value="">全部站点</option>${sites.map(s=>`<option ${s===site?'selected':''}>${s}</option>`).join('')}</select>`:'';
  const pages=Math.ceil(data.total/20);
  feed.innerHTML=`<div class="panel">
   ${heading?`<div class="titlebar"><h2>${heading} <small>${data.total}</small></h2>${filters}${q?`<a href="${url({q:'',page:''})}">清除</a>`:''}</div>`:''}
   <div class="tabs">${[['active','最近活跃'],['new','最新发布'],['hot','热门']].map(([id,t])=>`<a ${sort===id?'aria-current="page"':''} href="${url({sort:id,page:''})}">${t}</a>`).join('')}<button class="round" aria-label="刷新主题" data-refresh>${icon('refresh')}</button></div>
   ${data.threads.map(topic).join('') || (q||site?empty('没有匹配的主题','试试其他关键词或站点。'):empty('还没有帖子','从一个新话题开始吧。',`<a class="quiet" href="#/new/${board||'chat'}">发布主题</a>`))}
   ${pages>1?`<div class="foot">${page>1?`<a href="${url({page:page-1})}">上一页</a>`:''}${page} / ${pages}${page<pages?`<a href="${url({page:page+1})}">下一页</a>`:''}</div>`:''}
  </div>`;
  if(filters)$('#site-filter').onchange=e=>location.hash=url({site:e.target.value,page:''});
}

function person(){
  return auth.user?`<button class="action" type="button" data-login>${icon('person')}${esc(auth.user.name)}</button>`:'<button class="action" type="button" data-login>选择发帖身份</button>';
}
function editor(thread,board){
  const reply=!!thread;
  const draftKey=reply?'reply:'+thread.id:'topic:'+board;
  let saved={};try{saved=JSON.parse(localState(draftKey)||'{}')||{};}catch{}
  const id=Object.hasOwn(boards,saved.board)?saved.board:board;
  return `<form id="editor" class="${reply?'reply-form':'compose'}" data-key="${draftKey}" ${reply?`data-thread="${thread.id}"`:''}>
    ${reply?'<h2>发表回复</h2>':`<h1>发布主题</h1>
      <label>分区<select name="board">${Object.entries(boards).map(([key,[t]])=>`<option value="${key}" ${key===id?'selected':''}>${t}</option>`).join('')}</select></label>
      <label>标题<input name="title" minlength="2" maxlength="100" required value="${esc(saved.title)}" placeholder="用一句话概括你的主题"></label>
      <label id="site-label">反馈站点<input list="sites" name="site" placeholder="选择或输入站点域名" maxlength="253" value="${esc(saved.site)}"><datalist id="sites">${sites.map(s=>`<option value="${s}">`).join('')}</datalist></label>
      <label id="url-label">网站地址<input name="url" type="url" pattern="https://.+" placeholder="https://" maxlength="512" value="${esc(saved.url)}"></label>`}
    <label>${reply?'':'正文'}<textarea name="body" rows="${reply?4:9}" required minlength="${reply?1:2}" maxlength="${reply?2000:4000}" placeholder="写下回复…">${esc(saved.body)}</textarea></label>
    <div class="row">${person()}<span class="spacer"></span><small id="length"></small></div>
    <p class="notice">昵称和内容会公开。请勿填写私人信息。<a class="link" href="#/guide">社区指南</a></p>
    <div class="error" role="alert"></div>
    <div class="row"><button type="button" class="quiet" id="preview">预览</button><span class="spacer"></span><button class="primary" type="submit">${reply?'回复':'发布主题'}</button></div>
   </form>`;
}
function activateEditor(){
  const form=$('#editor');
  if(!form)return;
  const {thread,key}=form.dataset;
  const fields=form.elements;
  const values=()=>Object.fromEntries(new FormData(form));
  function update(){
    $('#length').textContent=`${fields.body.value.length} / ${fields.body.maxLength}`;
    if(thread)return;
    const board=fields.board.value;
    for(const [name,section] of [['site','feedback'],['url','links']]){
      fields[name].required=board===section;
      fields[name].disabled=board!==section;
      $('#'+name+'-label').hidden=board!==section;
    }
    fields.body.placeholder=boards[board][2];
  }
  update();
  form.oninput=()=>{
    update();
    localState(key,JSON.stringify(values()));
  };
  $('#preview').onclick=()=>{
    const {title,body}=values();
    pop(title||'内容预览',`<p class="preview">${esc(body||'还没有填写内容。')}</p><button class="quiet" data-finish>继续编辑</button>`);
    modal.querySelector('[data-finish]').onclick=()=>modal.close();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!auth.user)return login('发布前请选择身份，草稿会留在当前标签页。');
    const btn=e.submitter || form.querySelector('[type=submit]');
    btn.disabled=true;
    const err=form.querySelector('.error');err.textContent='';
    try{
      const {id}=await write(thread?`/threads/${thread}/replies`:'/threads','POST',values());
      localState(key,null);
      if(thread){
        await render(false);
        (document.getElementById(id)||$('#editor'))?.scrollIntoView({block:'center'});
      }else location.hash='#/thread/'+id;
      notify(thread?'回复已发布':'主题已发布');
    }catch(e){err.textContent=errorText(e);if(['unauthorized','unigun_required'].includes(e.message))login(errorText(e));}
    finally{btn.disabled=false;}
  };
}
function message(m,root=false){
  if(m.deleted)return `<article class="post muted" id="${m.id}">这条${root?'主题':'回复'}已删除。</article>`;
  return `<article class="post" id="${m.id}">
    ${root?`<div class="row">${tag(m.board)}<span class="site">${esc(m.site)}</span></div><h1>${esc(m.title)}</h1>`:''}
    <div class="row">${avatar(m)}${meta(m)}</div>
    <p class="content">${esc(m.body)}</p>
    ${m.authorType==='archive'?'<p class="notice">从个人主页迁入。原作者可以用发布时的浏览器打开<a class="link" href="https://home.hachile.org/#discussion-archive">管理我的留言</a>，随时删除原文。</p>':''}
    ${m.url?`<a class="link" href="${esc(m.url)}" target="_blank" rel="nofollow ugc noopener noreferrer">${icon('chain')}${esc(m.url)}</a>`:''}
    <div class="row">${likeButton(m)}${deleteButton(m)}<span class="spacer"></span>
    ${root?`<button class="action" data-copy>${icon('copy')}复制链接</button>`:''}
    <button class="action" data-reply="${m.id}">${icon('reply')}回复</button></div>
    </article>`;
}
const back=()=>`<div class="breadcrumb"><a class="back" href="${esc(previousList)}">${icon('back')}返回列表</a></div>`;
function detail({thread,replies,hasMore}){
  activeBoard=thread.board;nav(activeBoard);
  document.title=(thread.title||'已删除的主题')+' | Hachile Forum';
  feed.innerHTML=`<div class="panel">${back()}${message(thread,true)}<h2 class="reply-head">${thread.replyCount} 条回复</h2>
    <div id="replies">${replies.map(r=>message(r)).join('')}</div>
    <div class="foot" ${hasMore?'':'hidden'}><button id="more">加载更多回复</button></div>
    ${thread.deleted?'':editor(thread)}</div>`;
  let offset=replies.length;
  $('#more').onclick=async e=>{
    const btn=e.currentTarget;btn.disabled=true;
    try{
      const more=await request('/threads/'+thread.id+'?offset='+offset);
      if(!btn.isConnected)return;
      $('#replies').insertAdjacentHTML('beforeend',more.replies.map(r=>message(r)).join(''));
      offset+=more.replies.length;btn.parentNode.hidden=!more.hasMore;
    }catch(e){notify(errorText(e));}finally{btn.disabled=false;}
  };
  activateEditor();
}
function guide(){
  return `<div class="panel">${back()}<article class="guide">
   <h1>社区指南</h1>
   <p>欢迎来到 Hachile Forum。所有人都能阅读，选好身份就可以发帖、回复和点赞。</p>
   <h2>发在哪里？</h2>
   ${Object.entries(boards).map(([id,[name,,text]])=>`<p><a href="#/board/${id}">${name}</a>　${text}</p>`).join('')}
   <h2>怎样管理自己的内容？</h2>
   <p>用发帖时的身份打开<a href="#/mine">我的帖子</a>，在主题旁点「删除」并确认。也可以直接在列表和帖子详情中删除自己的主题，在回复下方删除自己的回复。没有删除时限，即使已经有人回复也能删除原帖。</p>
   <p>本机身份凭浏览器 Cookie 识别，最多保留一年。昵称可以重复，请认准站务标记。清除网站数据或换设备后，本机身份无法找回。UniGun 适合跨设备使用，论坛登录最多持续 24 小时。你可以在 UniGun 取消授权，或在这里切回本机身份。两种身份的发帖记录不合并。</p>
   <h2>哪些信息会公开？</h2>
   <p>帖子、回复、发布时的昵称、身份类型、时间及点赞数量均公开。主页留言也可能出现在 <a href="https://home.hachile.org/#discussion">Gunpowder 的主页</a>。友链申请中的网址会公开，请不要写入私人联系方式或带有访问凭证的链接。</p>
   <p>内容和点赞记录由论坛保存，供展示、管理归属和防止重复点赞。草稿暂存在当前标签页，发布后清除。删除自己的帖子会清除正文、昵称及点赞，保留已有回复的楼层。</p>
   <p>标有「旧留言」的帖子来自原个人主页，可以直接回复和点赞。原作者可用发布时的浏览器打开<a href="https://home.hachile.org/#discussion-archive">管理我的留言</a>。从主页删除后，论坛也会同步移除原文。</p>
   <h2>讨论规则</h2><p>尊重不同意见，不发广告、骚扰内容或他人隐私。如需举报或协助删除，请把主题链接发给<a href="https://home.hachile.org/#contact">站长</a>。</p>
  </article></div>`;
}
$('.skip').onclick=e=>{e.preventDefault();feed.focus();};
const search=$('#search input');
function openSearch(){
  $('.mast').classList.add('expanded');search.focus();search.select();
}
$('#open-search').onclick=openSearch;
$('#search').onsubmit=e=>{
  e.preventDefault();const q=search.value.trim();
  location.hash=q?'#/?q='+encodeURIComponent(q):'#/';
  $('.mast').classList.remove('expanded');search.blur();
};
search.addEventListener('search',()=>{if(!search.value && location.hash.includes('q='))location.hash='#/';});
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!modal.open&&!e.target.closest('input,textarea,select')){e.preventDefault();openSearch();}
  if(e.key==='Escape')$('.mast').classList.remove('expanded');
});
document.addEventListener('click',e=>{if(!e.target.closest('.mast'))$('.mast').classList.remove('expanded');});
function confirmDelete(button){
  const id=button.dataset.delete;
  const title=button.closest('article').querySelector('.topic-title,h1')?.textContent;
  const prompt=title?'确定删除主题《'+title+'》？':'确定删除这条回复？';
  pop(prompt,'<p>删除后，原文、署名和收到的点赞将被清除，无法恢复。已有的其他回复会保留。</p><div class="row"><button data-cancel>取消</button><button class="danger spacer" data-confirm>确认删除</button></div>');
  modal.querySelector('[data-cancel]').onclick=()=>modal.close();
  modal.querySelector('[data-confirm]').onclick=async e=>{
    const btn=e.currentTarget;btn.disabled=true;
    try{await write('/messages/'+id,'DELETE',{});modal.close();await render(false);notify('已删除');}
    catch(e){
      if(['unauthorized','unigun_required'].includes(e.message))login('请重新登录发帖时的身份，再确认删除。');
      else modal.querySelector('.error').textContent=errorText(e);
    }
    finally{btn.disabled=false;}
  };
}
feed.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if('login' in d)login();
  if('refresh' in d)render(false);
  if('delete' in d)confirmDelete(b);
  if('copy' in d){
    try{await navigator.clipboard.writeText(location.href);notify('已复制主题链接');}
    catch{pop('复制链接',`<input readonly value="${esc(location.href)}">`);modal.querySelector('input').select();}
  }
  if('reply' in d && $('#editor')){
    const t=$('#editor textarea');
    if($('#replies').contains(b)&&!t.value){
      t.value='@'+b.closest('article').querySelector('.meta b').textContent+' ';
      t.dispatchEvent(new Event('input',{bubbles:true}));
    }
    t.focus();t.scrollIntoView({block:'center'});
  }
  if('like' in d){
    if(!auth.user)return login('请先选择点赞身份。');
    b.disabled=true;
    try{
      const result=await write('/messages/'+d.like+'/like','PUT',{liked:b.getAttribute('aria-pressed')!=='true'});
      b.setAttribute('aria-pressed',String(result.liked));b.setAttribute('aria-label',result.liked?'取消点赞':'点赞');
      b.querySelector('span').textContent=result.likeCount;
    }catch(e){if(['unauthorized','unigun_required'].includes(e.message))login(errorText(e));else notify(errorText(e));}
    finally{b.disabled=false;}
  }
});
async function render(scroll=true){
  const seq=++requestId;
  const [rawPath,query]=location.hash.replace(/^#\/?/,'').split('?');
  const params=new URLSearchParams(query);
  const [view,id]=rawPath.split('/');
  const mine=view==='mine';
  const board=view==='board'&&Object.hasOwn(boards,id)?id:'';
  const path=mine?'mine':board?'board/'+board:'';
  activeBoard=board;
  const page=['new','thread','guide'].includes(view)?view:'list';
  document.body.dataset.page=page;
  $('.hero').hidden=!!(view||params.get('q'));
  if(mine)$('#mine').setAttribute('aria-current','page');else $('#mine').removeAttribute('aria-current');
  search.value=params.get('q')||'';
  document.title=(boards[board]?.[0] || {new:'发布主题',guide:'社区指南',mine:'我的帖子'}[view]||'讨论广场')+' | Hachile Forum';
  if(scroll)window.scrollTo(0,0);
  nav(view && !board?null:board);
  try{
    if(page==='guide'){feed.innerHTML=guide();return;}
    if(page==='new'){
      const section=Object.hasOwn(boards,id)?id:'chat';
      nav(section);feed.innerHTML='<div class="panel">'+back()+editor(null,section)+'</div>';
      activateEditor();return;
    }
    if(mine&&!auth.user){
      feed.innerHTML='<div class="panel">'+empty('我的帖子','选择身份，查看和管理自己发布的主题。','<button class="quiet" data-login>选择身份</button>')+'</div>';return;
    }
    feed.innerHTML='<div class="panel loading" role="status">正在读取主题…</div>';
    if(page==='thread'){
      if(!/^[0-9a-f-]{36}$/.test(id))throw Error('not_found');
      const data=await request('/threads/'+id);
      if(seq===requestId)detail(data);
    }else{
      previousList='#/'+path+(params.size?'?'+params:'');
      const filters=new URLSearchParams();
      if(mine)filters.set('mine','1');if(board)filters.set('board',board);
      for(const key of ['sort','q','site'])if(params.get(key))filters.set(key,params.get(key));
      if(params.get('page'))filters.set('offset',String((Number(params.get('page'))-1)*20));
      const data=await request('/threads?'+filters);
      if(seq!==requestId)return;
      if(!data.threads.length && Number(params.get('page'))>1){
        const last=Math.max(1,Math.ceil(data.total/20));
        params.set('page',String(last));
        location.replace('#/'+path+'?'+params);
        return;
      }
      counts=data.counts;nav(mine?null:board);
      listing(data,{board,params,mine,path});
    }
  }catch(e){
    if(seq!==requestId)return;
    feed.innerHTML='<div class="panel">'+back()+empty('无法打开',errorText(e),'<button class="quiet" data-refresh>重试</button>')+'</div>';
  }
}
const callback=new URLSearchParams(location.search).get('unigun');
if(callback){
  const dest=localState('forum-return')||'#/';
  history.replaceState(null,'',location.pathname+(dest.startsWith('#/')?dest:'#/'));
  localState('forum-return',null);
}
async function init(){
  try{
    if(callback==='connected'){
      auth=await request('/session','POST',{ticket:await ticket()});
      notify('已使用 UniGun 登录');
    }else auth=await request('/session');
  }catch(e){if(callback)login(errorText(e));}
  showUser();
  await render(false);
}
window.addEventListener('hashchange',()=>render());
init();
