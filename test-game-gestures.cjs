const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
const file=path.join(__dirname,'game-gestures.js');assert(fs.existsSync(file),'game gesture arbiter exists');
const window={};vm.runInNewContext(fs.readFileSync(file,'utf8'),{window});
function make(){const events=[];const g=window.CavernGestures.create({hitTest:()=>({kind:'firefly',id:7}),tap:(...a)=>events.push(['tap',...a]),hold:(...a)=>events.push(['hold',...a]),release:r=>events.push(['release',r]),drag:(...a)=>events.push(['drag',...a]),pinch:d=>events.push(['pinch',d]),unlock:()=>events.push(['unlock'])});return{g,events};}
const down=(g,id=1,x=10,y=10,t=0)=>g.down({pointerId:id,clientX:x,clientY:y,pointerType:'touch'},t);
const move=(g,id,x,y,t)=>g.move({pointerId:id,clientX:x,clientY:y},t);
let a=make();down(a.g);a.g.up({pointerId:1},100);assert.equal(a.events.filter(x=>x[0]==='tap').length,1);assert(!a.events.some(x=>x[0]==='hold'));
a=make();down(a.g);a.g.tick(419);assert(!a.events.some(x=>x[0]==='hold'));a.g.tick(430);a.g.tick(1000);a.g.up({pointerId:1},1300);assert.equal(a.events.filter(x=>x[0]==='hold').length,1);assert.equal(a.events.filter(x=>x[0]==='release').length,1);assert(!a.events.some(x=>x[0]==='tap'));
a=make();down(a.g);move(a.g,1,50,10,100);a.g.tick(800);a.g.up({pointerId:1},900);assert(a.events.some(x=>x[0]==='drag'));assert(!a.events.some(x=>['tap','hold'].includes(x[0])));
a=make();down(a.g);a.g.tick(500);down(a.g,2,80,10,510);move(a.g,2,120,10,550);a.g.up({pointerId:2},600);a.g.up({pointerId:1},650);assert(a.events.some(x=>x[0]==='release'));assert(a.events.some(x=>x[0]==='pinch'));assert(!a.events.some(x=>x[0]==='tap'));
a=make();down(a.g);a.g.tick(500);a.g.cancel();a.g.tick(2000);a.g.up({pointerId:1},2500);assert.equal(a.events.filter(x=>x[0]==='release').length,1);assert.equal(a.g.active,false);assert(!a.events.some(x=>x[0]==='tap'));
a=make();down(a.g);move(a.g,1,14,13,150);a.g.up({pointerId:1},250);assert(a.events.some(x=>x[0]==='tap'));assert(!a.events.some(x=>x[0]==='drag'));
console.log('PASS: tap, hold-once, drag threshold, pinch cancellation, lost gesture, touch jitter');
