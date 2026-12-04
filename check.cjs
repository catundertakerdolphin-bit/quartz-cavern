const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const filename=process.argv[2]||'shell.html',page=fs.readFileSync(path.resolve(__dirname,filename),'utf8');
const js=page.match(/<script id="scene">([\s\S]*?)<\/script>/)?.[1]||[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const key='quartz-cavern.settings.v1';
const trackingKey='quartz-cavern.tracking.v1';
const trackingParams=[['maxTargets',12,1,12],['captureRate',24,1,24],['boxSize',13,12,40],['lineWidth',1.7,.5,2],['curve',.6,0,1],['connections',7,0,8],['orbitSpeed',1,.1,2],['duty',.38,.15,1],['trail',.4,0,.8]];
const params=[
 ['roughness','uRoughness',.62,0,1],['clarity','uClarity',.72,0,1],['ior','uIOR',1.46,1.05,1.85],
 ['warmth','uWarmth',.65,0,1],['light','uLight',1.15,.3,2.5],['caustics','uCaustics',1.15,0,2.5],
 ['water','uWater',1,0,2],['mist','uMist',.65,0,1.5],['fireflies','uFireflies',.65,0,1.5],
 ['exposure','uExposure',1.45,.65,2.4],['crystal-detail','uCrystalDetail',.8,0,1],
 ['diffusion','uDiffusion',.40,0,1],['dispersion','uDispersion',.24,0,1],['dust','uDust',.22,0,1],['rose','uRose',.42,0,1]
];
const cameras=['orbit','near','far','reset','detail','palette'],cases=[];
function test(name,fn){cases.push([name,fn]);}
function near(a,b){assert(Math.abs(a-b)<.00001,a+' should equal '+b);}
function env({mobile=false,works=true,reduced=false,stored=null,storedTracking=null,storageThrows=false,audioFails=false,probeFails=false,postWorks=false}={}){
 let now=0,job,draws=0;const storage=new Map([[key,stored],[trackingKey,storedTracking]]),u={},frames=[],audioCalls={created:0,start:0,stop:0,dispose:0,volume:null};
 const tracker={created:0,renders:[],clears:0,disposes:0},probe={created:0,submissions:[],polls:[],resets:0,disposes:0,sample:null,pollFn:null};
 const binding={target:null,program:null,vao:null};
 const post={created:0,begins:[],presents:[],disposed:0,mode:'ready',target:{},program:{},vao:{}};
 const gl=new Proxy({bindFramebuffer:(_,target)=>binding.target=target,useProgram:program=>binding.program=program,
 bindVertexArray:vao=>binding.vao=vao,getShaderParameter:()=>true,getProgramParameter:()=>true,getUniformLocation:(_,n)=>n,
 uniform3f:(n,...v)=>u[n]=v,uniform2f:(n,...v)=>u[n]=v,uniform1f:(n,v)=>u[n]=v,uniform1i:(n,v)=>u[n]=v,drawArrays:()=>{draws++;frames.push({camera:Array.from(u.uCam||[]),sceneTime:u.uTime,width:u.uRes?.[0],height:u.uRes?.[1],moon:u.uMoon,post:u.uPost,...binding});}},{get:(o,k)=>o[k]??(()=>({}))});
 const all={},el=id=>all[id]??(all[id]=node(id));
 function node(id){const classes=new Set(),tag=page.match(new RegExp('<[^>]+\\bid="'+id+'"[^>]*>'))?.[0]||'';
  return {clientWidth:mobile?390:1200,clientHeight:mobile?844:760,handlers:{},attr:{},value:tag.match(/\bvalue="([^"]*)"/)?.[1]||'',disabled:/\bdisabled\b/.test(tag),hidden:/\bhidden\b/.test(tag),checked:/\bchecked\b/.test(tag),textContent:'',
   addEventListener(k,f){this.handlers[k]=f;},setPointerCapture(){},setAttribute(k,v){this.attr[k]=String(v);},focus(){this.focused=true;},getContext:()=>works?gl:null,classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k),toggle(k,force){const on=force===undefined?!classes.has(k):!!force;if(on)classes.add(k);else classes.delete(k);return on;}}};}
 const document={body:node('body'),hidden:false,handlers:{},querySelector:s=>el(s.slice(1)),getElementById:el,addEventListener(k,f){this.handlers[k]=f;}};
 const localStorage={getItem(k){assert([key,trackingKey].includes(k),'known storage key');if(storageThrows)throw Error('blocked');return storage.get(k)??null;},setItem(k,v){assert([key,trackingKey].includes(k),'known storage key');if(storageThrows)throw Error('blocked');storage.set(k,v);}};
 const window={devicePixelRatio:mobile?3:1,handlers:{},localStorage,addEventListener(k,f){this.handlers[k]=f;},createCavernAudio(){audioCalls.created++;return {enabled:false,async start(){audioCalls.start++;if(audioFails)throw Error('denied');this.enabled=true;return true;},stop(){audioCalls.stop++;this.enabled=false;},setVolume(v){audioCalls.volume=v;},dispose(){audioCalls.dispose++;}};},
  CavernTracking:{create(canvas){assert.equal(canvas,el('tracking-layer'));tracker.created++;return {render(args){tracker.renders.push({...args,camera:Array.from(args.camera),settings:{...args.settings}});},clear(){tracker.clears++;},dispose(){tracker.disposes++;}};}},
  createCavernVisibility(context,location){assert.equal(context,gl);assert.equal(location,'uProbe');probe.created++;if(probeFails)throw Error('probe unavailable');return {submit(args){probe.submissions.push({...args,camera:Array.from(args.camera),frame:frames.at(-1),glState:{...binding}});return true;},poll(time){probe.polls.push(time);return probe.pollFn?probe.pollFn(time):probe.sample;},reset(){probe.resets++;probe.sample=null;},dispose(){probe.disposes++;probe.sample=null;}};}};
 if(postWorks)window.createCavernPost=(context,source)=>{
  post.created++;assert.equal(context,gl);assert.equal(source,'test post shader');
  if(postWorks==='initThrow')throw Error('post setup unavailable');
  return {
   begin(width,height){post.begins.push({width,height});if(post.mode==='unavailable')return false;binding.target=post.target;return true;},
   present(args){
    post.presents.push({...args,scene:frames.at(-1)});
    // A failed composite can leave its own rendering state active.
    binding.program=post.program;binding.vao=post.vao;
    if(post.mode==='presentThrow')throw Error('post present failed');
    binding.target=null;binding.program=frames.at(-1).program;binding.vao=frames.at(-1).vao;
   },
   dispose(){post.disposed++;}
  };
 };
 el('post-fragment').textContent='test post shader';
 el('fragment').textContent='dummy';
 vm.runInNewContext(js,{document,window,localStorage,matchMedia:q=>({matches:q.includes('pointer')?mobile:reduced}),performance:{now:()=>now},requestAnimationFrame:f=>(job=f,1),cancelAnimationFrame:()=>job=null,console:{warn(){}}});
 const e={all,el,canvas:el('view'),u,document,window,audioCalls,tracker,probe,post,frames,stored:(name=key)=>storage.get(name),now:()=>now*.001,count:()=>draws,
  advance(n=1,step=35){while(n--&&job){now+=step;const f=job;job=null;f(now);}},
  click(id){assert.equal(typeof el(id).onclick,'function',id+' click handler');return el(id).onclick();},
  input(id,value){el(id).value=String(value);assert.equal(typeof el(id).handlers.input,'function',id+' input handler');el(id).handlers.input({target:el(id)});this.advance();},
  check(id,value){el(id).checked=value;assert.equal(typeof el(id).handlers.change,'function',id+' change handler');el(id).handlers.change({target:el(id)});this.advance();},
  complete(overrides={}){const sent=probe.submissions.at(-1);assert(sent,'a probe was submitted');probe.sample={camera:sent.camera.slice(),sceneTime:sent.sceneTime,sampledAt:sent.now,pixels:Uint8Array.from({length:48},(_,i)=>i%4===0||i%4===3?255:i%4===1?128:0),...overrides};return probe.sample;},
  visible(v){document.hidden=!v;document.handlers.visibilitychange?.();}};
 e.advance(5);return e;
}
test('growth UI/uniform removed; labeled native ranges and audio hook present',()=>{
 assert(!/growth-range|id="growth"|uGrowth|model-details/.test(page),'obsolete growth UI/uniform remains');
 for(const [id,,value,min,max] of params){const tag=page.match(new RegExp('<input\\b[^>]*id="'+id+'"[^>]*>'))?.[0];assert(tag,id+' range exists');assert(tag.includes('type="range"'));assert(new RegExp('<label\\b[^>]*for="'+id+'"').test(page));for(const [k,v] of [['min',min],['max',max],['value',value]])near(Number(tag.match(new RegExp('\\b'+k+'="([^"]*)"'))?.[1]),v);}
 assert(page.indexOf('__AUDIO__')<page.indexOf('<script id="scene">')||!page.includes('__AUDIO__'));
});
for(const mobile of [false,true]){
 const v=mobile?'mobile':'desktop';
 test(v+': default uniforms, stable camera and existing camera controls',()=>{
  const e=env({mobile});assert(e.count()>0);for(const [,u,d] of params)near(e.u[u],d);assert(!('uGrowth' in e.u));assert.equal(e.all.orbit.attr['aria-pressed'],'false');
  const initial=e.u.uCam.slice(),distance=()=>Math.hypot(...e.u.uCam);assert.equal(e.u.uRes[0],mobile?240:840);e.advance(150);assert.deepEqual(e.u.uCam,initial);
  e.canvas.handlers.pointerdown({pointerId:1,clientX:150,clientY:290});e.canvas.handlers.pointermove({pointerId:1,clientX:240,clientY:294});e.canvas.handlers.pointerup({pointerId:1});e.advance(14);assert(Math.abs(initial[0]-e.u.uCam[0])>1);
  const before=distance();e.click('near');e.advance(14);assert(distance()<before-.4);e.click('far');e.advance(14);assert(distance()>before-.1);e.click('reset');e.advance(28);assert(Math.abs(initial[0]-e.u.uCam[0])<.01);
  e.canvas.handlers.keydown({key:'ArrowLeft',preventDefault(){}});e.advance(14);assert(Math.abs(initial[0]-e.u.uCam[0])>.6);e.click('detail');e.advance();assert.equal(e.u.uTier,1);
 });
 test(v+': every range changes its GL uniform and persists; reset preserves camera',()=>{
  const e=env({mobile});for(const [id,u,,min,max] of params){for(const n of [min,max,Math.round((min+max)*50)/100]){e.input(id,n);near(e.u[u],n);near(Number(e.all[id+'-value'].textContent),n);}}
  const saved=JSON.parse(e.stored());assert.equal(saved.version,1);near(saved.values.uRoughness,.5);
  e.click('near');e.advance(20);const camera=e.u.uCam.slice();e.click('settings-reset');e.advance();for(const [,u,d]of params)near(e.u[u],d);assert(Math.abs(camera[2]-e.u.uCam[2])<.01);
 });
 test(v+': panel is collapsed, toggles and Escape closes with focus return',()=>{
  const e=env({mobile});assert.equal(e.el('debug-panel').hidden,true);e.click('settings');assert.equal(e.el('debug-panel').hidden,false);assert.equal(e.el('settings').attr['aria-expanded'],'true');
  e.document.handlers.keydown({key:'Escape'});assert.equal(e.el('debug-panel').hidden,true);assert(e.el('settings').focused);
 });
 test(v+': reduced motion and hidden tab preserve animation clock',()=>{
  const e=env({mobile,reduced:true}),t=e.u.uTime;e.advance(40);near(e.u.uTime,t);e.input('light',1.8);near(e.u.uLight,1.8);
  const a=env({mobile}),before=a.u.uTime;a.visible(false);a.advance(3,30000);near(a.u.uTime,before);a.visible(true);a.advance();assert(a.u.uTime-before<.05);
 });
 test(v+': context loss disables visual controls but keeps audio available',()=>{
  const e=env({mobile});e.canvas.handlers.webglcontextlost({preventDefault(){}});assert(!e.canvas.classList.contains('live'));assert(!e.all.still.classList.contains('gone'));
  for(const id of [...cameras,...params.map(p=>p[0])])assert(e.el(id).disabled,id+' disabled');assert(!e.el('sound').disabled);assert(!e.el('volume').disabled);
 });
}
test('persistence restores finite values, clamps bounds and rejects invalid fields',()=>{
 const e=env({stored:JSON.stringify({version:1,values:{uRoughness:.37,uIOR:900,uLight:'bad',uMist:null,uWater:-9},volume:150})});
 near(e.u.uRoughness,.37);near(e.u.uIOR,1.85);near(e.u.uLight,1.15);near(e.u.uMist,.65);near(e.u.uWater,0);assert.equal(e.el('volume').value,'100');assert.equal(e.audioCalls.created,0);
 for(const stored of ['{bad','null','[]',JSON.stringify({version:99,values:{uRoughness:0}})]){const a=env({stored});near(a.u.uRoughness,.62);}
 const a=env({storageThrows:true});a.input('clarity',.8);near(a.u.uClarity,.8);
});
test('sound is gesture-only, volume persists, toggle stops and pagehide disposes',async()=>{
 const e=env();assert.equal(e.audioCalls.created,0);e.input('volume',40);assert.equal(e.audioCalls.created,0);await e.click('sound');
 assert.equal(e.audioCalls.created,1);assert.equal(e.audioCalls.start,1);near(e.audioCalls.volume,.4);assert.equal(e.el('sound').attr['aria-pressed'],'true');
 await e.click('sound');assert.equal(e.audioCalls.stop,1);assert.equal(e.el('sound').attr['aria-pressed'],'false');assert.equal(JSON.parse(e.stored()).volume,40);e.window.handlers.pagehide({persisted:false});assert.equal(e.audioCalls.dispose,1);
});
test('audio start failure is recoverable and does not affect the visual scene',async()=>{
 const e=env({audioFails:true});await e.click('sound');assert.equal(e.el('sound').attr['aria-pressed'],'false');assert(!e.el('sound').disabled);assert(e.el('audio-status').textContent.includes('Sound'));assert(e.canvas.classList.contains('live'));
});
test('WebGL failure keeps poster, disables visual controls and allows sound',async()=>{
 const e=env({works:false});for(const id of [...cameras,...params.map(p=>p[0])])assert(e.el(id).disabled,id+' disabled');assert(e.el('help').textContent.includes('still image'));assert.equal(e.count(),0);await e.click('sound');assert.equal(e.audioCalls.start,1);
});
test('tracking stays idle while off and its native controls have labels',()=>{
 const e=env();e.advance(60);assert.equal(e.probe.submissions.length,0);assert.equal(e.tracker.renders.length,0);assert.equal(e.el('tracking-tools').hidden,true);
 assert(/<canvas\b[^>]*id="tracking-layer"[^>]*aria-hidden="true"/.test(page));
 for(const [name,value,min,max]of trackingParams){const id='track-'+name,tag=page.match(new RegExp('<input\\b[^>]*id="'+id+'"[^>]*>'))?.[0];assert(tag,id+' range exists');assert(tag.includes('type="range"'));assert(new RegExp('<label\\b[^>]*for="'+id+'"').test(page));for(const [field,n]of [['value',value],['min',min],['max',max]])near(Number(tag.match(new RegExp('\\b'+field+'="([^"]*)"'))?.[1]),n);}
});
for(const mobile of [false,true]){
 const v=mobile?'mobile':'desktop';
 test(v+': tracking enables orbit, persists mode and restores the previous orbit state',()=>{
  for(const prior of [false,true]){const e=env({mobile});if(prior)e.click('orbit');const initial=e.u.uCam.slice();e.click('tracking');assert.equal(e.el('tracking').attr['aria-pressed'],'true');assert.equal(e.el('orbit').attr['aria-pressed'],'true');assert(e.document.body.classList.contains('tracking-on'));assert.equal(e.el('tracking-tools').hidden,false);assert.equal(JSON.parse(e.stored(trackingKey)).enabled,true);
   e.advance(45);assert(Math.abs(e.u.uCam[0]-initial[0])>.05,'tracking actually moves the camera');const clears=e.tracker.clears,resets=e.probe.resets;
   e.click('tracking');assert.equal(e.el('orbit').attr['aria-pressed'],String(prior));assert.equal(e.el('tracking').attr['aria-pressed'],'false');assert(!e.document.body.classList.contains('tracking-on'));assert(e.el('tracking-tools').hidden);assert.equal(JSON.parse(e.stored(trackingKey)).enabled,false);assert(e.tracker.clears>clears);assert(e.probe.resets>resets);
  }
 });
 test(v+': tracking and cave panels are mutually exclusive, with Escape focus return',()=>{
  const e=env({mobile});e.click('tracking');e.click('settings');assert(!e.el('debug-panel').hidden);e.click('tracking-settings');assert(!e.el('tracking-panel').hidden);assert(e.el('debug-panel').hidden);assert.equal(e.el('settings').attr['aria-expanded'],'false');
  e.click('settings');assert(!e.el('debug-panel').hidden);assert(e.el('tracking-panel').hidden);assert.equal(e.el('tracking-settings').attr['aria-expanded'],'false');
  e.click('tracking-settings');e.document.handlers.keydown({key:'Escape'});assert(e.el('tracking-panel').hidden);assert(e.el('tracking-settings').focused);
  e.click('tracking-settings');e.click('tracking');assert(e.el('tracking-panel').hidden);
 });
 test(v+': tracking ranges clamp, persist and reset without altering crystal settings',()=>{
  const e=env({mobile});e.input('clarity',.31);e.input('roughness',.42);const crystals=e.stored();e.click('tracking');
  for(const [name,value,min,max]of trackingParams){const id='track-'+name;e.input(id,999);near(e.tracker.renders.at(-1).settings[name],max);near(parseFloat(e.el(id+'-value').textContent),name==='duty'?max*100:name==='lineWidth'?max*.6:max);e.input(id,-999);near(e.tracker.renders.at(-1).settings[name],min);e.input(id,'invalid');near(e.tracker.renders.at(-1).settings[name],value);}
  e.input('track-boxSize',31);e.check('track-labels',false);e.check('track-dashed',false);assert.equal(e.tracker.renders.at(-1).settings.dashed,false);let saved=JSON.parse(e.stored(trackingKey));assert.equal(saved.options.boxSize,31);assert.equal(saved.options.labels,false);assert.equal(saved.options.dashed,false);
  e.click('tracking-reset');e.advance();saved=JSON.parse(e.stored(trackingKey));for(const [name,value]of trackingParams)near(saved.options[name],value);assert.equal(saved.options.labels,true);assert.equal(saved.options.dashed,true);assert.equal(saved.enabled,true);assert.equal(e.stored(),crystals);near(e.u.uClarity,.31);near(e.u.uRoughness,.42);
  e.input('track-boxSize',33);e.click('settings-reset');e.advance();assert.equal(JSON.parse(e.stored(trackingKey)).options.boxSize,33);
 });
 test(v+': probes and overlay receive the camera/time of the last GL draw',()=>{
  const e=env({mobile});e.click('tracking');e.click('orbit');e.advance();e.canvas.handlers.keydown({key:'ArrowLeft',preventDefault(){}});e.advance(1);
  const sent=e.probe.submissions.at(-1),render=e.tracker.renders.at(-1);assert.deepEqual(sent.camera,Array.from(e.u.uCam));near(sent.sceneTime,e.u.uTime);near(sent.now,e.now());assert.deepEqual(sent.camera,sent.frame.camera);near(sent.sceneTime,sent.frame.sceneTime);assert.equal(sent.width,e.u.uRes[0]);assert.equal(sent.height,e.u.uRes[1]);
  assert.deepEqual(render.camera,Array.from(e.u.uCam));near(render.sceneTime,e.u.uTime);assert.equal(render.width,e.canvas.clientWidth);assert.equal(render.height,e.canvas.clientHeight);assert.equal(render.dpr,mobile?3:1);assert.equal(render.enabled,true);assert.equal(render.visibility,null,'annotations await an actual probe result');
 });
}
test('tracking rejects missing, old-scene and mismatched-camera samples',()=>{
 const e=env();e.click('tracking');e.click('orbit');e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null);
 const good=e.complete();e.advance();assert.equal(e.tracker.renders.at(-1).visibility,good.pixels);
 e.complete({sceneTime:e.u.uTime-2});e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null,'stale scene sample rejected');
 e.complete({camera:[e.u.uCam[0]+2,e.u.uCam[1],e.u.uCam[2]]});e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null,'old camera sample rejected after a pan');
 e.probe.sample=null;e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null);
});
test('tracking restores valid preferences and ignores malformed data without touching cave settings',()=>{
 const storedTracking=JSON.stringify({version:1,enabled:true,options:{maxTargets:999,captureRate:-100,boxSize:'bad',lineWidth:null,curve:.35,connections:99,orbitSpeed:9,labels:false,duty:-9,trail:1.2,dashed:false}});
 const e=env({storedTracking,stored:JSON.stringify({version:1,values:{uClarity:.27},volume:12})});assert.equal(e.el('tracking').attr['aria-pressed'],'true');assert(e.document.body.classList.contains('tracking-on'));near(e.u.uClarity,.27);assert.equal(e.el('volume').value,'12');
 const options=e.tracker.renders.at(-1).settings;assert.equal(options.maxTargets,12);assert.equal(options.captureRate,1);assert.equal(options.boxSize,13);assert.equal(options.lineWidth,1.7);assert.equal(options.curve,.35);assert.equal(options.connections,8);assert.equal(options.orbitSpeed,2);assert.equal(options.labels,false);near(options.duty,.15);near(options.trail,.8);assert.equal(options.dashed,false);
 for(const storedTracking of ['{bad','null','[]',JSON.stringify({version:99,enabled:true}),JSON.stringify({version:1,enabled:'true',options:{labels:'false'}})]){const a=env({storedTracking});assert.equal(a.probe.submissions.length,0);near(Number(a.el('track-boxSize').value),13);assert.equal(a.el('track-labels').checked,true);assert.equal(a.el('track-dashed').checked,true);}
 const a=env({storageThrows:true});a.click('tracking');a.input('track-curve',.2);near(a.tracker.renders.at(-1).settings.curve,.2);
});
test('reduced-motion tracking keeps the camera still and continues probing a static GL frame',()=>{
 const e=env({reduced:true}),initial=e.u.uCam.slice(),initialTime=e.u.uTime;e.click('tracking');e.advance();assert.equal(e.el('orbit').attr['aria-pressed'],'false');const drawCount=e.count(),submissions=e.probe.submissions.length;
 const pixels=new Uint8Array(48).fill(255);e.probe.pollFn=now=>{const s=e.probe.submissions.at(-1);return {camera:s.camera.slice(),sceneTime:s.sceneTime,sampledAt:now-.01,pixels};};
 e.advance(60);assert.deepEqual(e.u.uCam,initial);near(e.u.uTime,initialTime);assert.equal(e.count(),drawCount,'static scene is not redrawn for tracking');assert(e.probe.submissions.length>submissions,'visibility probes continue without a new scene draw');assert.equal(e.tracker.renders.at(-1).visibility,pixels);assert.equal(e.tracker.renders.at(-1).reduced,true);
});
test('zero firefly intensity reaches the overlay and stops new visibility submissions',()=>{
 const e=env();e.click('tracking');e.advance();e.complete();const submissions=e.probe.submissions.length;e.input('fireflies',0);e.advance(12);near(e.u.uFireflies,0);assert.equal(e.tracker.renders.at(-1).intensity,0);assert.equal(e.probe.submissions.length,submissions);
 e.input('fireflies',.4);assert(e.probe.submissions.length>submissions);near(e.tracker.renders.at(-1).intensity,.4);
});
test('hidden tabs and resize clear tracking samples before the next visible frame',()=>{
 const e=env();e.click('tracking');e.advance();e.complete();e.advance();assert(e.tracker.renders.at(-1).visibility);const resets=e.probe.resets,clears=e.tracker.clears,submissions=e.probe.submissions.length;
 e.visible(false);assert(e.probe.resets>resets);assert(e.tracker.clears>clears);e.advance(3,10000);assert.equal(e.probe.submissions.length,submissions);e.visible(true);e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null);
 e.complete();const before=e.probe.resets;e.canvas.clientWidth=900;e.window.handlers.resize();assert(e.probe.resets>before);e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null);assert.equal(e.tracker.renders.at(-1).width,900);
});
test('context loss clears tracking mode, disables its button and exposes the fallback status',()=>{
 const e=env();e.click('tracking');e.click('tracking-settings');e.advance();const clears=e.tracker.clears;e.canvas.handlers.webglcontextlost({preventDefault(){}});
 assert(e.tracker.clears>clears);assert.equal(e.probe.disposes,1);assert(e.el('tracking').disabled);assert.equal(e.el('tracking').attr['aria-pressed'],'false');assert.equal(e.el('orbit').attr['aria-pressed'],'false');assert(!e.document.body.classList.contains('tracking-on'));assert(e.el('tracking-tools').hidden);assert(e.el('tracking-panel').hidden);assert(e.el('help').textContent.includes('still image'));
 const submissions=e.probe.submissions.length;e.advance(20);assert.equal(e.probe.submissions.length,submissions);
 const missing=env({probeFails:true});assert(missing.el('tracking').disabled);assert(missing.canvas.classList.contains('live'));
});
test('BFCache pagehide resets tracking resources, while a real exit disposes them',()=>{
 const e=env();e.click('tracking');e.advance();e.complete();const resets=e.probe.resets,clears=e.tracker.clears;e.window.handlers.pagehide({persisted:true});assert(e.probe.resets>resets);assert(e.tracker.clears>clears);assert.equal(e.probe.disposes,0);assert.equal(e.tracker.disposes,0);
 e.advance();assert.equal(e.tracker.renders.at(-1).visibility,null);e.window.handlers.pagehide({persisted:false});assert.equal(e.probe.disposes,1);assert.equal(e.tracker.disposes,1);
});
test('palette transitions preserve authored scene values, volume and tracking preferences on reload',()=>{
 const e=env({stored:JSON.stringify({version:1,values:{uWarmth:.93,uLight:1.82,uClarity:.47},volume:61})});
 near(e.u.uMoon,0);assert.equal(e.el('palette').attr['aria-pressed'],'false');
 e.input('dispersion',.66);e.input('dust',.51);e.input('rose',.12);e.input('diffusion',.73);
 e.click('tracking');e.input('track-duty',.48);e.input('track-trail',.39);e.check('track-dashed',false);
 const tracking=e.stored(trackingKey),original=JSON.parse(e.stored());
 e.click('palette');assert.equal(e.el('palette').attr['aria-pressed'],'true');assert(e.document.body.classList.contains('moon-palette'));
 const saved=JSON.parse(e.stored());assert.equal(saved.palette,'moon');assert.equal(saved.volume,61);assert.deepEqual(saved.values,original.values);
 e.advance();const early=e.u.uMoon;assert(early>0 && early<1);e.advance(5);assert(e.u.uMoon>early && e.u.uMoon<1);
 e.advance(30);near(e.u.uMoon,1);near(e.u.uWarmth,.93);near(e.u.uLight,1.82);assert.equal(e.stored(trackingKey),tracking);
 const restored=env({stored:e.stored(),storedTracking:tracking});near(restored.u.uMoon,1);near(restored.u.uDiffusion,.73);near(restored.u.uDispersion,.66);
 near(restored.u.uDust,.51);near(restored.u.uRose,.12);assert.equal(restored.el('volume').value,'61');assert.equal(restored.el('track-dashed').checked,false);
 restored.click('palette');restored.advance();assert(restored.u.uMoon>0&&restored.u.uMoon<1);restored.advance(40);near(restored.u.uMoon,0);
 restored.click('palette');restored.click('settings-reset');restored.advance(40);near(restored.u.uMoon,0);assert.equal(JSON.parse(restored.stored()).palette,'warm');
 assert.equal(restored.stored(trackingKey),tracking);
 const unknown=env({stored:JSON.stringify({version:1,palette:'unknown',values:{uRose:.31},volume:34})});
 near(unknown.u.uMoon,0);near(unknown.u.uRose,.31);assert.equal(unknown.el('volume').value,'34');
});
test('hidden and reduced-motion frames do not advance the palette transition',()=>{
 const e=env();e.click('palette');e.advance();const before=e.u.uMoon;
 e.visible(false);const count=e.count();e.advance(4,15000);near(e.u.uMoon,before);assert.equal(e.count(),count);
 e.visible(true);e.advance();assert(e.u.uMoon>before&&e.u.uMoon<1);
 const staticView=env({reduced:true});staticView.click('palette');staticView.advance();near(staticView.u.uMoon,1);
 const frames=staticView.count();staticView.advance(20);assert.equal(staticView.count(),frames);
 staticView.click('palette');staticView.advance();near(staticView.u.uMoon,0);
});
test('clean-frame hotkeys hide UI while live tracking persists; text controls keep their keystrokes',()=>{
 const e=env();e.click('tracking');e.advance();e.complete();e.advance();
 const normal=e.tracker.renders.at(-1),storedTrack=e.stored(trackingKey);
 assert(normal.topInset>0&&normal.visibility);assert(!e.document.body.classList.contains('clean-frame'));
 for(const key of ['h','H','р','Р']){
  e.document.handlers.keydown({key,target:{tagName:'INPUT'}});e.advance();assert(!e.document.body.classList.contains('clean-frame'));
  e.document.handlers.keydown({key,target:{tagName:'CANVAS'}});e.advance();
  assert(e.document.body.classList.contains('clean-frame'));let latest=e.tracker.renders.at(-1);
  assert.equal(latest.topInset,0);assert.equal(latest.enabled,true);assert(latest.visibility);assert.equal(e.el('tracking').attr['aria-pressed'],'true');
  e.document.handlers.keydown({key,target:{tagName:'CANVAS'}});e.advance();assert(!e.document.body.classList.contains('clean-frame'));
  assert.equal(e.tracker.renders.at(-1).topInset,normal.topInset);
 }
 assert.equal(e.stored(trackingKey),storedTrack);
 const rule=page.match(/body\.clean-frame\s+\.tag[^{}]+\{[^}]+\}/)?.[0];
 assert(rule && rule.includes('.toolbar') && rule.includes('.debug-panel') && rule.includes('.tracking-tools') && !rule.includes('#tracking-layer'));
});
test('postprocessing uses the scene frame, uniforms and backing resolution, and can decline any frame',()=>{
 const e=env({postWorks:true});assert.equal(e.post.created,1);
 e.input('diffusion',.86);e.input('dispersion',.19);e.input('dust',.37);e.click('palette');e.advance();
 const scene=e.frames.at(-1),present=e.post.presents.at(-1);
 assert.equal(present.scene,scene);assert.equal(scene.post,1);assert.equal(scene.target,e.post.target);
 assert.equal(present.width,scene.width);assert.equal(present.height,scene.height);near(present.time,scene.sceneTime);near(present.moon,scene.moon);
 near(present.diffusion,.86);near(present.dispersion,.19);near(present.dust,.37);assert.equal(present.reduced,false);
 e.post.mode='unavailable';const presents=e.post.presents.length;e.advance(2);
 assert.equal(e.post.presents.length,presents);assert.equal(e.frames.at(-1).post,0);assert.equal(e.frames.at(-1).target,null);
 e.post.mode='ready';e.advance();assert.equal(e.frames.at(-1).post,1);assert.equal(e.post.presents.length,presents+1);
 e.click('tracking');e.advance();const submission=e.probe.submissions.at(-1);
 assert.equal(submission.glState.target,null);assert.equal(submission.glState.program,submission.frame.program);assert.equal(submission.glState.vao,submission.frame.vao);
 const reduced=env({postWorks:true,reduced:true});assert.equal(reduced.post.presents.at(-1).reduced,true);reduced.click('palette');reduced.advance();
 near(reduced.post.presents.at(-1).moon,1);
});
test('a failed post composite redraws that frame directly and releases the failed pipeline',()=>{
 const e=env({postWorks:true}),previous=e.frames.at(-1);
 e.post.mode='presentThrow';const count=e.count();e.advance();
 assert.equal(e.post.disposed,1);assert.equal(e.count(),count+2);
 const [attempt,recovered]=e.frames.slice(-2);
 assert.equal(attempt.target,e.post.target);assert.equal(attempt.post,1);assert.equal(recovered.target,null);assert.equal(recovered.post,0);
 assert.equal(recovered.program,previous.program);assert.equal(recovered.vao,previous.vao);
 assert.deepEqual(recovered.camera,attempt.camera);near(recovered.sceneTime,attempt.sceneTime);
 const begins=e.post.begins.length;e.advance(4);assert.equal(e.post.begins.length,begins);assert(e.canvas.classList.contains('live'));
 const unsupported=env({postWorks:'initThrow'});assert(unsupported.canvas.classList.contains('live'));assert.equal(unsupported.u.uPost,0);
});
test('post resources survive BFCache and release on real exit or context loss',()=>{
 const e=env({postWorks:true});e.window.handlers.pagehide({persisted:true});assert.equal(e.post.disposed,0);
 e.visible(false);const count=e.post.presents.length;e.advance(4,5000);assert.equal(e.post.presents.length,count);
 e.visible(true);e.advance();assert(e.post.presents.length>count);
 e.window.handlers.pagehide({persisted:false});assert.equal(e.post.disposed,1);
 const lost=env({postWorks:true});lost.canvas.handlers.webglcontextlost({preventDefault(){}});
 assert.equal(lost.post.disposed,1);assert(lost.el('palette').disabled);const before=lost.count();lost.advance(5);assert.equal(lost.count(),before);
 lost.window.handlers.pagehide({persisted:false});assert.equal(lost.post.disposed,1);
});
if(!page.includes('__POSTER__'))test('built page embeds posters, scene, audio, tracking and postprocessing',()=>{
 const beforeScene=page.slice(0,page.indexOf('<script id="scene">'));
 assert(beforeScene.includes('createCavernPost'),'postprocessing is available before scene startup');
 const fragment=beforeScene.match(/<script[^>]+id="post-fragment"[^>]*>([\s\S]*?)<\/script>/)?.[1];
 assert(fragment && /void\s+main\s*\(/.test(fragment),'postprocess shader is embedded');
 assert.equal((page.match(/data:image\/jpeg;base64,/g)||[]).length,2);assert(!/__SHADER__|__MOBILE__|__AUDIO__|__TRACKING__|__VISIBILITY__|__FIREFLY_DATA__|__FIREFLY_GLSL__|__CRYSTAL_GLSL__|__POST_SHADER__|__POST_PROCESS__/.test(page));
 for(const [id,marker]of [['audio','createCavernAudio'],['tracking-engine','CavernTracking'],['tracking-visibility','createCavernVisibility']]){const script=page.match(new RegExp('<script id="'+id+'">([\\s\\S]*?)<\\/script>'))?.[1];assert(script&&script.includes(marker),id+' module is embedded');assert(page.indexOf('<script id="'+id+'">')<page.indexOf('<script id="scene">'));}
});
(async()=>{let passed=0,failed=0;for(const [name,run]of cases){try{await run();passed++;console.log('OK:',name);}catch(err){failed++;console.error('FAIL:',name,'—',err.message);}}console.log(passed+' passed, '+failed+' failed ('+filename+')');if(failed)process.exitCode=1;})();
