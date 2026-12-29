// A small dusk panorama, rasterized once. Only the commuter train moves.
const canvas = document.querySelector('.hero canvas');
const ctx = canvas.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let seed = 37;
const rnd = n => Math.floor(((seed = (seed * 16807) % 2147483647) / 2147483647) * n);
function box(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
}
function disc(x, y, r, c) {
  for (let i = -r; i <= r; i++) {
    const width = Math.round(Math.sqrt(r*r - i*i));
    box(x-width,y+i,2*width,1,c);
  }
}
const gradient = ctx.createLinearGradient(0, 0, 0, 114);
['#262959','#574398','#9855a3','#e97e91','#ffb274','#ffd39a'].forEach((c,i) => gradient.addColorStop(i/5,c));
box(0,0,800,128,gradient);
for(let i=0;i<142;i++) {
  const x=rnd(800),y=rnd(65);
  box(x,y,1,1,i%3?'#dbe5ffab':'#fff2be');
  if(i%13===0){ box(x-1,y,3,1,'#fffbdd'); box(x,y-2,1,5,'#fffbdd'); }
}
for (let i=0;i<23;i++) {
  let x=rnd(800), y=32+rnd(44);
  for(let j=0;j<7;j++) box(x+rnd(40),y+rnd(7),6+rnd(40),1+rnd(2),'#f9a29437');
}
const halo = ctx.createRadialGradient(567,64,22,567,64,89);
halo.addColorStop(0,'#ffd88388');halo.addColorStop(1,'#ff885500');box(470,0,185,118,halo);
disc(567,64,28,'#ffd47c');disc(567,63,27,'#ffe7a0');
for(let i=0;i<6;i++) box(523+rnd(31),64+3*i,35+rnd(42),1,'#ffac7a');
for(let i=0;i<5;i++) {
  const x=410+19*i, y=31+Math.floor(Math.sin(i)*6);
  box(x,y,2,1,'#382b64');box(x+4,y-1,2,1,'#382b64');box(x+2,y+1,2,1,'#382b64');
}
function block(x,base,w,h,c,lit) {
  const y=base-h;
  box(x,y,w,h,c);
  box(x,y,2,h,'#ec99b337');
  if(w>9)box(x+2,y-3,w-5,4,c);
  if(rnd(4)===1)box(x+4,y-8,1,8,c);
  for(let col=x+3;col<x+w-2;col+=4)for(let row=y+2;row<base-1;row+=4){
    if(rnd(5)<2)box(col,row,2,1,rnd(4)?lit:'#ffc880');
  }
}
for(let x=0;x<815;x+=8+rnd(8)) block(x,101,10+rnd(10),8+rnd(29),'#905790','#db8d9b');
for(let x=0;x<810;x+=10+rnd(12)) block(x,106,10+rnd(13),11+rnd(31),'#593f82','#a468a1');
// Pearl tower and stepped towers at the waterfront
const navy='#292656';
box(650,9,1,63,navy);box(649,7,3,2,'#ffae85');box(649,26,3,75,navy);
for(let i=-1;i<=1;i++)box(649+i*3,43,3,52,navy);
for(const [y,r] of [[31,3],[46,8],[75,12]]) {
  disc(650,y,r,navy);box(650-r,y-1,r*2,3,'#e47c92');box(649-r,y,2*r+2,1,'#ffc98e');
}
for(let i=0;i<4;i++)block(691+i*2,94,25-i*4,55+i*6,navy,'#9e87c2');
block(725,101,22,61,'#3c336d','#eb9d9f');block(761,103,21,74,navy,'#af94d6');
for(let i=0;i<18;i++)box(761+i,29-Math.floor(i*.55),1,11,navy);
block(469,95,19,51,'#3a306b','#b482b6');
for(let x=0;x<820;x+=15+rnd(9))block(x,107,20+rnd(13),10+rnd(17),navy,'#b28bc2');
box(0,104,800,25,'#49377b');
for(let i=0;i<530;i++)box(rnd(800),105+rnd(23),2+rnd(18),1,['#f5979488','#8564ad','#302d69'][rnd(3)]);
for(let i=0;i<26;i++) box(537+rnd(57),105+rnd(23),4+rnd(18),1,'#ffb177aa');
box(0,99,800,5,'#171941');box(0,98,800,1,'#fda381');
for(let x=0;x<800;x+=57){box(x,103,6,25,'#1c1e4c');box(x-3,103,12,4,'#202150');}
const base=document.createElement('canvas');base.width=800;base.height=128;
base.getContext('2d').drawImage(canvas,0,0);
function draw(x) {
  ctx.drawImage(base,0,0);
  for(let i=0;i<5;i++) {
    let a=x+i*41;
    box(a,87,40,11,'#22204e');box(a+2,86,36,1,'#fff0bc');
    box(a,88,40,8,'#e9ccca');box(a,94,40,2,'#e46265');
    for(let j=0;j<7;j++)box(a+2+j*5,89,4,j%3===0?6:4,(i+j)%4?'#ffe19f':'#4e497e');
    box(a+4,96,6,2,'#141638');box(a+30,96,6,2,'#141638');
  }
  box(x+204,89,2,7,'#ffb986');box(x+205,94,2,1,'#fff6ce');
  for(let a=12;a<800;a+=92){box(a,77,2,23,'#191b43');box(a-4,78,10,1,'#191b43');}
  box(0,81,800,1,'#322953');
}
let frame, x=405, last=0, visible=true;
function tick(t){
  if(t-last>48){x+=Math.min(2,(t-last)/105);last=t;if(x>800)x=-210;draw(Math.round(x));}
  frame=requestAnimationFrame(tick);
}
function start(){
  cancelAnimationFrame(frame);
  if(still.matches){draw(405);return;}
  if(visible && !document.hidden)frame=requestAnimationFrame(tick);
}
draw(x);
new IntersectionObserver(([e])=>{visible=e.isIntersecting;start()}).observe(canvas);
document.addEventListener('visibilitychange',start);still.addEventListener('change',start);
