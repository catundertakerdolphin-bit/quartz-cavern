'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const window={}, filename=path.join(__dirname,'firefly-game.js');
if(fs.existsSync(filename)) vm.runInNewContext(fs.readFileSync(filename,'utf8'),{window});
const seeds=JSON.parse(fs.readFileSync(path.join(__dirname,'fireflies.json')));
const start=(reduced=false)=>{assert.equal(typeof window.CavernFireflyGame?.create,'function','expected CavernFireflyGame.create');return window.CavernFireflyGame.create({seeds,reduced});};
function advance(game, seconds, time=0) {
  let state=game.snapshot();
  const n=Math.round(seconds*60);
  for(let i=1;i<=n;i++) state=game.update(1/60,time+i/60);
  return state;
}
const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const roots=s=>s.particles.filter(p=>p.generation===0);
const find=(s,id)=>s.particles.find(p=>p.id===id);
test('independent roots move and maintain stable IDs and topology; exported state is detached',()=>{
  const g=start(), first=g.snapshot();assert.equal(first.particles.length,12);assert.equal(first.holdingId,null);
  const later=advance(g,1);
  assert.equal(first.revision,later.revision);assert.equal(roots(later).length,12);
  assert(later.particles.every(p=>p.trackable&&p.alpha===1&&p.pulse>0&&p.size>0));
  assert(later.particles.every((p,i)=>p.id===seeds[i].id&&dist(p.position,first.particles[i].position)>.008));
  later.particles[0].position[0]=999;assert.notEqual(g.snapshot().particles[0].position[0],999);
});
test('two split generations preserve locality, sizes, stable identity and event ownership',()=>{
  const g=start();g.update(0,12);
  const initial=g.snapshot(), p=initial.particles[4];assert(g.tap(p.id));assert(!g.tap(p.id));
  const after=g.snapshot(),children=after.particles.filter(x=>x.generation===1);
  assert.equal(after.particles.length,14);assert.equal(children.length,3);assert(after.revision>initial.revision);
  assert(children.every(c=>c.trackable&&c.size<p.size&&dist(c.position,p.position)<.14&&c.id>=12));
  let ev=g.drainEvents();assert.equal(ev.length,1);assert.equal(ev[0].kind,'split');assert.equal(ev[0].id,p.id);assert.equal(ev[0].generation,0);assert.equal(g.drainEvents().length,0);
  const child=children[0];assert(g.tap(child.id));const dust=g.snapshot().particles.filter(x=>x.generation===2);
  assert(dust.length>=3&&dust.length<=4);assert(dust.every(d=>!d.trackable&&d.size<child.size&&dist(d.position,child.position)<.14));
  assert(!g.tap(dust[0].id));assert(!g.beginHold(dust[0].id));assert.equal(g.drainEvents()[0].generation,1);
  const fading=advance(g,2,12);assert(find(fading,dust[0].id).alpha<.8);
  assert.equal(advance(g,1,14).particles.filter(x=>x.generation===2).length,0);
});
test('five successful taps regenerate missing roots with fresh IDs over 3–5 seconds',()=>{
  const g=start(), old=g.snapshot().particles.map(p=>p.id);
  for(let i=0;i<4;i++)assert(g.tap(old[i]));
  for(let i=0;i<8;i++)assert(!g.tap(-1));assert.equal(roots(advance(g,6)).length,8);
  assert(g.tap(old[4]));assert.equal(roots(advance(g,2,6)).length,7);
  const restored=roots(advance(g,3.1,8));assert.equal(restored.length,12);
  assert(restored.every(p=>!old.slice(0,5).includes(p.id)&&p.alpha>.98));
});
test('a returning root condenses over 1.8 seconds while original roots are fully lit',()=>{
  const g=start();assert(roots(g.snapshot()).every(p=>p.alpha===1));
  for(let i=0;i<5;i++)assert(g.tap(i));
  let fresh=null,time=0;
  for(let i=0;i<5*60 && !fresh;i++){
    time+=1/60;
    fresh=roots(g.update(1/60,time)).find(p=>p.id>=12);
  }
  assert(fresh);assert(fresh.alpha<.03);
  const middle=find(advance(g,.5,time),fresh.id);assert(middle.alpha>.12 && middle.alpha<.3);
  const complete=find(advance(g,1.5,time+.5),fresh.id);assert.equal(complete.alpha,1);
});
test('hold pulls toward moving target, grows, delays warmth, and returns continuously',()=>{
  const g=start(), control=start(), id=0;assert(g.beginHold(id));assert(!g.beginHold(1));assert(!g.tap(1));
  assert.equal(g.drainEvents()[0].kind,'holdstart');let s=advance(g,1);assert.equal(s.warmth,0);assert.equal(s.lineBoost,1);
  s=advance(g,4,1);const free=advance(control,5);
  assert(s.warmth>.6&&s.tension>.65&&s.tension<=1);assert(find(s,id).size>find(free,id).size*1.4&&find(s,id).size<=find(free,id).size*1.801);
  const pulled=s.particles[3],home=find(free,pulled.id);
  assert(dist(pulled.position,find(s,id).position)<dist(home.position,find(free,id).position));
  assert(g.releaseHold('pointerup'));const released=g.snapshot();assert.equal(released.holdingId,null);assert.equal(released.lineBoost,0);
  assert(dist(pulled.position,find(released,pulled.id).position)<.0001);assert.equal(g.releaseHold('duplicate'),false);
  const cool=advance(g,5,5),normal=advance(control,5,5);
  assert(cool.warmth<.04&&cool.tension<.01);assert(dist(find(cool,pulled.id).position,find(normal,pulled.id).position)<.015);
  assert.deepEqual(Array.from(g.drainEvents(),e=>[e.kind,e.reason]),[['release','pointerup']]);
});
test('releasing just before commitment lets nearly merged lights separate and relight smoothly',()=>{
  const g=start();g.beginHold(0);const last=advance(g,5.9), dim=find(last,1);
  assert(dim.alpha<.3);
  assert(g.releaseHold('pointerup'));
  const released=find(g.snapshot(),1);
  assert.equal(released.alpha,dim.alpha);
  assert(dist(released.position,dim.position)<1e-5);
  const easing=find(advance(g,.1,5.9),1);assert(easing.alpha>dim.alpha&&easing.alpha<.65);
  assert.equal(advance(g,1,6).phase,'idle');
});
test('a six-second hold gathers every survivor, commits one unmoving core, then bursts once',()=>{
  const g=start();g.tap(0);g.beginHold(1);g.drainEvents();
  const almost=advance(g,5.95), anchor=find(almost,1);
  assert(almost.particles.every(p=>dist(p.position,anchor.position)<.025),'all roots and children reach the core');
  const merged=advance(g,.05,5.95);
  assert.equal(merged.phase,'merged');assert.equal(merged.holdingId,1);
  assert.equal(merged.particles.length,1);assert.equal(merged.warmth,1);
  assert.deepEqual(Array.from(g.drainEvents(),e=>e.kind),['merge']);
  assert.equal(g.releaseHold('pointerup'),false);g.cancel();assert(!g.tap(1));assert(!g.beginHold(1));
  const beforeBurst=advance(g,1.48,6);
  assert.equal(beforeBurst.phase,'merged');assert.deepEqual(beforeBurst.particles[0].position,merged.particles[0].position);
  const burst=advance(g,.02,7.48);assert.equal(burst.phase,'burst');assert.equal(burst.holdingId,null);
  assert(burst.particles.length>=32&&burst.particles.length<=64);
  assert(burst.particles.every(p=>p.generation===2&&!p.trackable&&p.size<anchor.size&&dist(p.position,anchor.position)<.05));
  const events=Array.from(g.drainEvents(),e=>[e.kind,e.reason]);
  assert.deepEqual(events,[['release','burst'],['burst',undefined]]);
  const spread=advance(g,.7,7.5);
  assert(spread.particles.every(p=>dist(p.position,merged.particles[0].position)>.1));
  assert(spread.warmth>0&&spread.warmth<burst.warmth);
});
test('dust fades and an interactive new flock appears progressively, keeping fresh stable IDs',()=>{
  const g=start(true),initialIds=new Set(g.snapshot().particles.map(p=>p.id));
  g.beginHold(0);const first=advance(g,7.5);assert.equal(first.phase,'burst');g.drainEvents();
  const hazy=advance(g,2.3,7.5);assert(hazy.particles.every(p=>p.alpha<.65&&!p.trackable));
  const early=advance(g,.5,9.8);assert.equal(early.phase,'rebirth');
  const returning=roots(early);assert.equal(returning.length,12);
  assert(returning.every(p=>!initialIds.has(p.id)&&p.alpha<.15));
  assert(!g.beginHold(returning[0].id));
  const idle=advance(g,2.5,10.3);
  assert.equal(idle.phase,'idle');assert.equal(idle.particles.length,12);assert(idle.warmth<.02);
  assert(roots(idle).every(p=>p.trackable&&p.alpha===1));
  assert.deepEqual(Array.from(g.drainEvents(),e=>e.kind),['rebirth']);
  assert(g.beginHold(roots(idle)[0].id));assert(g.cancel());assert(g.tap(roots(idle)[0].id));
});
test('suspended dt is bounded and reset interrupts even a committed merge',()=>{
  const g=start();g.beginHold(1);g.update(999,0);assert.equal(g.snapshot().holdingId,1);
  advance(g,6.3);assert.equal(g.snapshot().phase,'merged');
  const old=g.snapshot().particles.map(p=>p.id);
  const clean=g.reset();assert.equal(clean.phase,'idle');assert.equal(roots(clean).length,12);
  assert(clean.particles.every(p=>!old.includes(p.id)));assert.equal(clean.warmth,0);
  assert.equal(advance(g,4).phase,'idle');assert.equal(g.drainEvents().length,0);
});
test('saturated population remains bounded and roots recover under variable frame times',()=>{
  const g=start(true);let t=0,max=0;
  for(let i=0;i<8000;i++){
    const dt=[1/120,.041,1/30,.016][i%4];t+=dt;const s=g.update(dt,t);
    assert(s.particles.length<=64);assert.equal(new Set(s.particles.map(p=>p.id)).size,s.particles.length);max=Math.max(max,s.particles.length);
    assert(s.particles.every(p=>p.position.every(Number.isFinite)&&p.size>0&&p.alpha>=0&&p.alpha<=1));
    if(i%4===0){const p=s.particles.find(p=>p.generation===0)||s.particles.find(p=>p.generation===1);if(p)g.tap(p.id);}
  }
  assert(max>35);const s=g.update(NaN,Infinity);assert(s.particles.every(p=>p.position.every(Number.isFinite)));
});
