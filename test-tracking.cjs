'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = JSON.parse(fs.readFileSync(path.join(__dirname,'fireflies.json'),'utf8'));
const source = fs.readFileSync(path.join(__dirname,'tracking.js'),'utf8');
const window = {};
vm.runInNewContext(source.replace('__FIREFLY_DATA__', JSON.stringify(data)), {window});
const tracking=window.CavernTracking;
const approx=(actual, expected, tolerance=1e-7) => assert.ok(Math.abs(actual-expected)<tolerance, actual+' != '+expected);
const distance=(a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const aim=[.15,1.65,0], camera=[.15,1.65,8.35];
const rawVisibility=new Uint8Array(data.length*4);
for (const {id} of data) rawVisibility[id*4]=255;
const standard={width:1060,height:610,dpr:1.5,time:2.6,sceneTime:1.25,camera,enabled:true,intensity:1,visibility:rawVisibility,reduced:false};
const serial=value=>JSON.stringify(value);

{
  const initial=tracking.positions(0), later=tracking.positions(12.1);
  assert.equal(initial.length,data.length);
  assert.equal(serial(initial),serial(tracking.positions(0)));
  assert.equal(new Set(initial.map(p=>p.id)).size,data.length);
  for (const [i, p] of initial.entries()) {
    assert.equal(p.id,later[i].id);
    assert.ok(distance(p.position,later[i].position)>.04);
    assert.ok(distance(p.position,data[i].base)<.69);
    assert.ok(p.pulse>=.45 && p.pulse<=1);
  }
  // Taking a reference snapshot must not allow a client to mutate the source world.
  approx(initial[0].position[0],data[0].base[0]);
  approx(initial[0].position[2],data[0].base[2]+.38);
  initial[0].position[0]=999;
  approx(tracking.positions(0)[0].position[0],data[0].base[0]);
}

{
  for (const [w,h] of [[1060,610],[375,812]]) {
    const middle=tracking.project(aim,camera,w,h);
    approx(middle.x,w/2); approx(middle.y,h/2); approx(middle.depth,8.35);
    const right=tracking.project([aim[0]+1,aim[1],0],camera,w,h);
    const up=tracking.project([aim[0],aim[1]+1,0],camera,w,h);
    approx(right.x-middle.x,middle.scale);
    approx(middle.y-up.y,middle.scale);
    const nearer=tracking.project([aim[0]+.5,aim[1],4.175],camera,w,h);
    approx(nearer.x,right.x); approx(nearer.scale,2*middle.scale);
    assert.equal(tracking.project([.15,1.65,12],camera,w,h).visible,false);
    assert.equal(tracking.project([60,1.65,0],camera,w,h).visible,false);
    assert.equal(tracking.project(aim,aim,w,h).visible,false);
  }
  const rotated=[8.5,1.65,0];
  const center=tracking.project(aim,rotated,1060,610);
  assert.ok(tracking.project([.15,1.65,1],rotated,1060,610).x<center.x);
  // Same world distance has identical pixel scale on a narrow portrait viewport
  // even when more vertical canvas area is made available.
  approx(tracking.project(aim,camera,375,812).scale,tracking.project(aim,camera,375,940).scale);
}

function mockCanvas() {
  const log=[];
  const ctx={};
  for (const name of ['setTransform','clearRect','setLineDash','beginPath','moveTo','lineTo','bezierCurveTo','stroke','strokeRect','fillText']) {
    ctx[name]=(...args)=>log.push([name,...args, ...(name==='stroke'||name==='strokeRect' ? [ctx.lineWidth] : name==='fillText' ? [ctx.font] : [])]);
  }
  ctx.measureText=text=>({width:text.length*.6*Number(ctx.font.match(/([0-9.]+)px/)[1])});
  return {width:0,height:0, ctx, log, getContext:kind=>kind==='2d'?ctx:null};
}
const canvas=mockCanvas(), overlay=tracking.create(canvas);
const render=extra=>overlay.render({...standard,...extra,settings:{duty:1,...extra.settings}});
const all=render({});
assert.equal(all.targets.length,6);
assert.ok(all.links.length>=2 && all.links.length<=4);
assert.equal(canvas.width,1590); assert.equal(canvas.height,915);
assert.equal(canvas.log.filter(([op])=>op==='strokeRect').length,6);
assert.equal(canvas.ctx.strokeStyle,'#fff');
for (const [,text,x,y,font] of canvas.log.filter(([op])=>op==='fillText')) {
  assert.match(font,text.startsWith('F') ? /400 9px/ : /^4\.5px/);
}
for (const {label} of all.targets.filter(t=>t.label)) {
  const measured=Math.ceil(Math.max(...label.lines.map((str,i)=>str.length*.6*(i===0 ? 10 : 4.5))))+2;
  assert.equal(label.w,measured);
  assert.equal(label.h,label.lines.length===2 ? 19 : 12);
}

function checkLayout(scene,frame) {
  const boxes=scene.targets.map(p=>p.box), labels=scene.targets.map(p=>p.label).filter(Boolean);
  const overlap=(a,b)=>a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y;
  const byId=new Map(scene.targets.map(p=>[p.id,p]));
  const flyById=new Map(tracking.positions(frame.sceneTime).map(fly=>[fly.id,fly]));
  for (const p of scene.targets) {
    assert.ok(frame.visibility[p.id*4]>127);
    assert.ok(p.box.w>=12 && p.box.w<=40);
    assert.ok(p.box.y>=(frame.topInset ?? (frame.width<=720?126:80)));
    const xy=tracking.project(flyById.get(p.id).position,frame.camera,frame.width,frame.height);
    approx(p.box.x+p.box.w/2,xy.x);
    approx(p.box.y+p.box.h/2,xy.y);
    if (p.label) assert.equal(p.label.lines[0],'F'+String(p.id+1).padStart(2,'0'));
    if (p.label?.lines.length===2) {
      const fields=p.label.lines[1].split(' ');
      assert.deepEqual(Array.from(fields,field=>field[0]),['X','Y','Z']);
      fields.forEach((token,i)=>approx(Number(token.slice(1).replace('−','-')),p.position[i],.005001));
    }
  }
  for (const [i,label] of labels.entries()) {
    assert.ok(label.y>=(frame.topInset ?? (frame.width<=720?126:80)));
    assert.ok(label.x>=0 && label.x+label.w<=frame.width && label.y+label.h<=frame.height-30);
    assert.ok(!boxes.some(box=>overlap(box,label)));
    assert.ok(!labels.slice(i+1).some(other=>overlap(other,label)));
  }
  assert.ok(scene.links.length<=(frame.settings?.connections ?? 3));
  for (const link of scene.links) {
    assert.ok(byId.has(link.from) && byId.has(link.to) && link.from!==link.to);
    if (link.c1) {
      for (const [x,y] of [link.c1,link.c2]) {
        assert.ok(Number.isFinite(x)&&Number.isFinite(y));
        assert.ok(x>=0 && x<=frame.width && y>=(frame.topInset ?? (frame.width<=720?126:80)) && y<=frame.height-30);
      }
    }
    for (const [id,x,y] of [[link.from,link.x1,link.y1],[link.to,link.x2,link.y2]]) {
      const box=byId.get(id).box;
      assert.ok(x<box.x||x>box.x+box.w||y<box.y||y>box.y+box.h);
    }
  }
}
checkLayout(all,standard);
assert.ok(all.targets.filter(p=>p.label?.lines.length===2).length>=3);
const single=all.targets[0].id;
const occluded=new Uint8Array(rawVisibility.length).fill(0);
occluded[single*4]=128;
occluded[((single+1)%data.length)*4+1]=255; // High pulse cannot bypass an occluding rock.
const one=render({visibility:occluded});
assert.equal(one.targets.length,1); assert.equal(one.targets[0].id,single);
assert.equal(one.links.length,0);
occluded[single*4]=127;
assert.equal(render({visibility:occluded}).targets.length,0);

const reduced=render({reduced:true,time:.1});
assert.equal(serial(reduced),serial(render({reduced:true,time:12.77})));
const sequence=Array.from({length:12},(_,i)=>render({time:i*.22}));
assert.ok(new Set(sequence.map(s=>s.targets.map(x=>x.id).join(','))).size>=3);
assert.ok(new Set(sequence.map(s=>s.links.map(x=>x.from+'-'+x.to).join(','))).size>=3);
for (const extra of [{width:390,height:844,dpr:4},{width:320,height:740,dpr:2,topInset:178},{width:880,height:490,dpr:1,topInset:124},{width:613,height:330,dpr:2},{width:1280,height:410,dpr:1}]) {
  const frame={...standard,...extra};
  const result=overlay.render(frame);
  checkLayout(result,frame);
  assert.ok(result.targets.length<=(frame.width<=720?4:6));
  assert.equal(canvas.width,frame.width*Math.min(2,frame.dpr));
}
// Verify option effects at both the planned geometry and drawn Canvas API.
const locked={reduced:true,time:0,sceneTime:1.25};
const minimal=render({...locked,settings:{maxTargets:1,boxSize:12,connections:0,labels:false}});
assert.equal(minimal.targets.length,1); assert.equal(minimal.links.length,0);
assert.equal(minimal.targets[0].label.lines.length,1);
const broad=render({...locked,settings:{maxTargets:12,boxSize:40,connections:8,curve:1}});
assert.ok(broad.targets.length>6); assert.equal(broad.links.length,8);
assert.ok(broad.targets[0].box.w>=minimal.targets[0].box.w*2.4);
assert.ok(broad.targets.some(p=>p.label?.lines.length===2));
checkLayout(broad,{...standard,...locked,settings:{connections:8}});
const straightAt=canvas.log.length;
const straight=render({...locked,settings:{curve:0,lineWidth:.5,connections:2}});
assert.equal(straight.links.length,2);
assert.ok(straight.links.every(l=>!l.c1 && !l.c2));
assert.ok(!canvas.log.slice(straightAt).some(([op])=>op==='bezierCurveTo'));
assert.equal(canvas.log.slice(straightAt).find(([op])=>op==='stroke')[1],.3);
const curvedAt=canvas.log.length;
const curved=render({...locked,settings:{curve:1,lineWidth:2,connections:2}});
assert.equal(canvas.log.slice(curvedAt).filter(([op])=>op==='bezierCurveTo').length,2);
assert.equal(canvas.log.slice(curvedAt).find(([op])=>op==='stroke')[1],1.2);
assert.ok(curved.links.some(l=>Math.abs((l.c1[0]-l.x1)*(l.y2-l.y1)-(l.c1[1]-l.y1)*(l.x2-l.x1))>1));
const stableCurves=render({...locked,time:90,settings:{curve:1,lineWidth:2,connections:2}});
assert.equal(serial(stableCurves),serial(curved));
const slow=render({time:.24,settings:{captureRate:1}});
const fast=render({time:.24,settings:{captureRate:12}});
assert.notEqual(serial(slow.targets.map(t=>t.id)),serial(fast.targets.map(t=>t.id)));
// 24 Hz genuinely advances acquisition twice as fast; it is not clamped to 12.
const twice=render({time:.24,settings:{captureRate:24}});
assert.notEqual(serial(twice.targets.map(t=>t.id)),serial(fast.targets.map(t=>t.id)));
assert.equal(serial(twice.targets.map(t=>t.id)),serial(render({time:.48,settings:{captureRate:12}}).targets.map(t=>t.id)));
const singleVisible=rawVisibility.map((v,i)=>i===single*4?255:0);
const flash=render({time:.005,visibility:singleVisible});
const hold=render({time:.12,visibility:singleVisible});
assert.equal(flash.targets[0].enter,true); assert.equal(hold.targets[0].enter,false);
assert.ok(flash.targets[0].box.w>hold.targets[0].box.w);
approx(flash.targets[0].x,hold.targets[0].x);
const crowded=render({width:390,height:844,settings:{maxTargets:12}});
assert.ok(crowded.targets.length>0 && crowded.targets.length<=4);
// Sparse locks exchange a few individual IDs. At full duty the previous
// occupancy remains available. Sample actual displayed frames, including holds.
const sparseCanvas=mockCanvas(), sparse=tracking.create(sparseCanvas);
const sparseOptions={maxTargets:11,captureRate:12,connections:5,curve:.6,duty:.38,trail:.22,dashed:true};
const sparseRender=(time,extra={})=>sparse.render({...standard,time,sceneTime:1.25,...extra,
  settings:{...sparseOptions,...extra.settings}});
const activeHistory=[], seen=new Set();
for (let i=0;i<90;i++) {
  const frame=sparseRender(i/30);
  activeHistory.push(frame.targets.map(t=>t.id));
  frame.targets.forEach(t=>seen.add(t.id));
  assert.ok(frame.targets.length>=2 && frame.targets.length<=5);
  assert.ok(frame.trails.length<=10);
  assert.ok(frame.trails.every(t=>t.age>=0 && t.age<.22 && t.alpha>0 && t.alpha<=.27));
}
assert.ok(seen.size>=9);
const updates=activeHistory.slice(1).filter((ids,i)=>serial(ids)!==serial(activeHistory[i]));
assert.ok(updates.length>4 && updates.length<70);
assert.ok(activeHistory.slice(1).every((ids,i)=>ids.some(id=>activeHistory[i].includes(id))));
const legacy=sparseRender(3,{settings:{duty:1}});
assert.ok(legacy.targets.length>=9);
const oneHistory=Array.from({length:45},(_,i)=>sparseRender(4+i/30,{visibility:singleVisible}).targets.length);
assert.ok(oneHistory.includes(0) && oneHistory.includes(1));
assert.ok(sparseCanvas.log.some(([op,dash])=>op==='setLineDash' && dash.length>0));

// A retired curve fades in place relative to the moving world and is invalidated
// on occlusion. Its screen vertices must be newly projected for the new camera.
const phases=[];
for (let i=0;i<4;i++) phases.push(sparseRender(8+i*.035));
let last=phases.at(-1), tail=last.trails[0];
assert.ok(tail,'Expected one retired curve after the acquisition changes');
const movedCamera=[.49,1.7,8.20];
const moved=sparseRender(8.119,{camera:movedCamera});
const movedTail=moved.trails.find(l=>l.from===tail.from && l.to===tail.to);
assert.ok(movedTail && movedTail.alpha<tail.alpha);
assert.ok(Math.hypot(movedTail.x1-tail.x1,movedTail.y1-tail.y1)>.01);
const endpoint=tracking.project(tracking.positions(1.25)[tail.from].position,movedCamera,standard.width,standard.height);
assert.ok(Math.max(Math.abs(movedTail.x1-endpoint.x),Math.abs(movedTail.y1-endpoint.y))<=21.1);
const mask=rawVisibility.slice();
mask[tail.from*4]=0;
const gone=sparseRender(8.125,{camera:movedCamera,visibility:mask});
assert.ok(!gone.targets.some(p=>p.id===tail.from));
assert.ok([...gone.links,...gone.trails].every(l=>l.from!==tail.from && l.to!==tail.from));
sparse.clear();
assert.equal(sparseRender(8.14).trails.length,0);
sparseRender(8.25);
assert.equal(sparseRender(8.26,{hidden:true}).trails.length,0);
assert.equal(sparseRender(8.27).trails.length,0);
assert.equal(sparseRender(8.35,{reduced:true}).trails.length,0);
assert.equal(serial(sparseRender(8.36,{reduced:true})),serial(sparseRender(20,{reduced:true})));
assert.equal(sparseRender(20.1,{settings:{trail:0}}).trails.length,0);
const reset=sparseCanvas.log.length;
sparseRender(20.11,{settings:{dashed:false,trail:0}});
assert.ok(sparseCanvas.log.slice(reset).filter(([op])=>op==='setLineDash').every(([,v])=>v.length===0));
assert.equal(sparseRender(20.2,{settings:{connections:0}}).trails.length,0);
sparse.dispose();

for (const off of [{enabled:false},{intensity:0},{visibility:null}]) {
  render({});
  const previous=canvas.log.length;
  const next=render(off);
  assert.equal(next.targets.length,0);
  assert.ok(canvas.log.slice(previous).some(([op])=>op==='clearRect'));
  assert.ok(!canvas.log.slice(previous).some(([op])=>op==='strokeRect'));
}
render({});
overlay.dispose(); const length=canvas.log.length;
assert.equal(render({}).targets.length,0); assert.equal(canvas.log.length,length);
console.log('Tracking projection, occlusion, labels, links, motion, resizing and disposal passed.');

// Dynamic slots carry arbitrary stable IDs; dust and occluded slots never lock.
{
 const gameCanvas=mockCanvas(),game=tracking.create(gameCanvas);
 const particles=Array.from({length:18},(_,slot)=>({id:101+slot*17,position:[-2.3+(slot%6)*.9,.65+Math.floor(slot/6)*.9,0],size:.025,pulse:.8,seed:.5,alpha:1,generation:slot%2,trackable:true}));
 const visibility=new Uint8Array(64*4);particles.forEach((_,slot)=>visibility[slot*4]=255);
 const frame={...standard,particles,visibility,reduced:true,time:0,settings:{duty:1,maxTargets:12,connections:8,lineWidth:2},topInset:0};
 const plain=game.render(frame),plainLog=gameCanvas.log.slice(),boostAt=gameCanvas.log.length;
 const boost=game.render({...frame,lineBoost:1}),boostLog=gameCanvas.log.slice(boostAt);
 assert.equal(plain.links.length,8);assert.equal(boost.links.length,8,'hold must not add connections');
 assert.equal(plainLog.find(([op])=>op==='stroke')[1],1.2);
 assert.equal(boostLog.find(([op])=>op==='stroke')[1],1.5,'hold adds a restrained accent to fine links');
 assert.equal(plainLog.find(([op])=>op==='strokeRect').at(-1),1.2);
 assert.equal(boostLog.find(([op])=>op==='strokeRect').at(-1),1.2,'hold does not thicken boxes');
 assert.equal(JSON.stringify(plain.links),JSON.stringify(boost.links),'hold preserves the connection geometry');
 assert(plain.targets.every(p=>p.id>=101));assert.equal(plain.hitPoints.length,18);
 visibility[0]=0;particles[1].trackable=false;particles[2].alpha=0;
 const points=tracking.projectVisible(frame);
 assert.equal(points.length,15);assert(!points.some(p=>[101,118,135].includes(p.id)));
 const order=[...particles].reverse(),remapped=new Uint8Array(64*4);
 order.forEach((p,slot)=>remapped[slot*4]=visibility[particles.indexOf(p)*4]);
 const reordered=tracking.projectVisible({...frame,particles:order,visibility:remapped});
 assert.equal(JSON.stringify([...points.map(p=>p.id)].sort((a,b)=>a-b)),JSON.stringify([...reordered.map(p=>p.id)].sort((a,b)=>a-b)));
 game.dispose();console.log('Dynamic tracking stable IDs, slot visibility, hit points, dust filtering and restrained hold-link stroke boost passed.');
}
