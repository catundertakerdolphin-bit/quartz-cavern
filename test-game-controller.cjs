const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert/strict');
assert(fs.existsSync(path.join(__dirname,'game-controller.js')),'controller is implemented');
const events=[],window={CavernTracking:{projectVisible:f=>(f.particles||[]).filter((p,i)=>f.visibility?.[i*4]>0&&p.trackable).map(p=>({...p,x:100,y:100,scale:100}))},createCavernInteractionAudio:()=>({unlock(){events.push('unlock');return Promise.resolve(true)},split(){events.push('split')},crystal(){events.push('crystal')},hold(){},merge(){events.push('merge')},burst(){events.push('burst')},rebirth(){events.push('rebirth')},release(){},setVolume(){},setMuted(){},dispose(){}})};
for(const name of ['firefly-game.js','game-gestures.js','game-controller.js'])vm.runInNewContext(fs.readFileSync(path.join(__dirname,name),'utf8'),{window,console});
const seeds=JSON.parse(fs.readFileSync(path.join(__dirname,'fireflies.json')));
(async()=>{
let changed=0;const play=window.createCavernPlay({seeds,reduced:false,renderer:{pickCrystal:()=>2},input(){changed++},volume:.25,soundChanged(){}});
assert(!play.active);play.setEnabled(true);let snap=play.advance(.016,0,0);
function frame(){snap=play.snapshot();play.useFrame({width:400,height:700,camera:[0,2,8],particles:snap.particles,sceneTime:0},Uint8Array.from({length:snap.particles.length*4},(_,i)=>i%4===0?255:0));}
frame();play.pointer('down',{pointerId:1,clientX:100,clientY:100},0);play.pointer('up',{pointerId:1},100);assert.equal(play.snapshot().particles.filter(p=>p.generation===1).length,3);await new Promise(resolve=>setImmediate(resolve));assert(events.includes('split'));
play.pointer('down',{pointerId:2,clientX:350,clientY:500},200);play.pointer('up',{pointerId:2},300);await new Promise(resolve=>setImmediate(resolve));assert(events.includes('crystal'));
frame();play.pointer('down',{pointerId:3,clientX:100,clientY:100},400);play.advance(.1,1,900);assert.notEqual(play.snapshot().holdingId,null);play.setEnabled(false);assert.equal(play.snapshot().holdingId,null);assert(!play.active);assert(changed>0);
play.setEnabled(true);frame();const beforeHover=changed;play.pointer('move',{pointerId:99,clientX:22,clientY:30},1000);assert.equal(changed,beforeHover,'hover must not delay camera or lower render quality');
play.pointer('down',{pointerId:9,clientX:100,clientY:100},1000);play.advance(.01,1,1500);
for(let i=0;i<31;i++)play.advance(.2,1+i*.2,1700+i*200);
assert.equal(play.snapshot().phase,'merged','six seconds of wall time commits merge even at5fps');
for(let i=0;i<10;i++)play.advance(.2,8+i*.2,8000+i*200);
assert.equal(play.snapshot().phase,'burst');assert.equal(play.snapshot().holdingId,null,'merged dwell ends in automatic burst');
await new Promise(resolve=>setImmediate(resolve));assert(events.includes('merge')&&events.includes('burst'));
play.reset();frame();play.pointer('down',{pointerId:19,clientX:100,clientY:100},20000);play.advance(.01,20,20500);
for(let i=0;i<12;i++)play.advance(.5,20+i*.5,21000+i*500);
assert.equal(play.snapshot().phase,'merged','foreground GPU stalls must not slow the six-second hold clock');
play.setEnabled(false);play.setEnabled(true);assert.equal(play.snapshot().phase,'idle','leaving play clears a committed cycle');
const factory=window.createCavernInteractionAudio;window.createCavernInteractionAudio=()=>({...factory(),unlock:()=>Promise.resolve(false)});
const silent=window.createCavernPlay({seeds,renderer:{pickCrystal:()=>null}});silent.setEnabled(true);silent.unlock();await new Promise(resolve=>setImmediate(resolve));assert.equal(silent.audible,false,'failed audio unlock is not displayed as audible');silent.dispose();
console.log('PASS: splitting, picking, gestures, stalled-frame deadlines, mode reset and truthful sound state');

})().catch(e=>{console.error(e);process.exitCode=1;});
