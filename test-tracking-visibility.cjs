const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sourcePath=path.join(__dirname,'tracking-visibility.js');
assert(fs.existsSync(sourcePath),'tracking-visibility.js must implement asynchronous probe readback');
const source=fs.readFileSync(sourcePath,'utf8');
const cases=[];function test(name,run){cases.push([name,run]);}

function fakeGL({complete=true,count:particleCount=12}={}){
 let next=1;const calls=[],created=[],deleted=[],waits=[];
 const gl={RGBA8:0x8058,RGBA:0x1908,UNSIGNED_BYTE:0x1401,TEXTURE_2D:0x0DE1,TEXTURE_MIN_FILTER:0x2801,TEXTURE_MAG_FILTER:0x2800,TEXTURE_WRAP_S:0x2802,TEXTURE_WRAP_T:0x2803,NEAREST:0x2600,CLAMP_TO_EDGE:0x812F,
  FRAMEBUFFER:0x8D40,FRAMEBUFFER_BINDING:0x8CA6,FRAMEBUFFER_COMPLETE:0x8CD5,COLOR_ATTACHMENT0:0x8CE0,TEXTURE_BINDING_2D:0x8069,PIXEL_PACK_BUFFER:0x88EB,PIXEL_PACK_BUFFER_BINDING:0x88ED,STREAM_READ:0x88E1,
  SYNC_GPU_COMMANDS_COMPLETE:0x9117,ALREADY_SIGNALED:0x911A,TIMEOUT_EXPIRED:0x911B,CONDITION_SATISFIED:0x911C,WAIT_FAILED:0x911D,TRIANGLES:4,
  calls,created,deleted,waits,lost:false,failDraw:false,framebuffer:null,texture:null,packBuffer:null,viewportValue:[0,0,640,360],probe:0,program:'scene-program',vao:'scene-vao'};
 const make=kind=>{const object={kind,id:next++};created.push(object);calls.push(['create',kind]);return object;};
 for(const [kind,field]of [['Texture','texture'],['Framebuffer','framebuffer'],['Buffer','packBuffer']]){
  gl['create'+kind]=()=>make(kind);
  gl['delete'+kind]=object=>{assert(!deleted.includes(object),'resource deleted twice');deleted.push(object);calls.push(['delete',kind]);};
 }
 gl.getParameter=p=>p===gl.FRAMEBUFFER_BINDING?gl.framebuffer:p===gl.TEXTURE_BINDING_2D?gl.texture:p===gl.PIXEL_PACK_BUFFER_BINDING?gl.packBuffer:null;
 gl.bindTexture=(target,obj)=>{gl.texture=obj;calls.push(['bindTexture',target,obj]);};
 gl.bindFramebuffer=(target,obj)=>{gl.framebuffer=obj;calls.push(['bindFramebuffer',target,obj]);};
 gl.bindBuffer=(target,obj)=>{gl.packBuffer=obj;calls.push(['bindBuffer',target,obj]);};
 for(const name of ['texParameteri','texImage2D','framebufferTexture2D','bufferData'])gl[name]=(...args)=>calls.push([name,...args]);
 gl.checkFramebufferStatus=()=>complete?gl.FRAMEBUFFER_COMPLETE:0x8CD6;
 gl.uniform1i=(loc,v)=>{assert.equal(loc,'uProbe');gl.probe=v;calls.push(['uniform1i',loc,v]);};
 gl.viewport=(...v)=>{gl.viewportValue=v;calls.push(['viewport',...v]);};
 gl.drawArrays=(...v)=>{calls.push(['drawArrays',...v]);if(gl.failDraw)throw Error('lost draw');assert.equal(gl.probe,1);assert.deepEqual(gl.viewportValue,[0,0,particleCount,1]);assert(gl.framebuffer);};
 gl.readPixels=(...v)=>{assert(gl.packBuffer,'readPixels must target PBO');assert.equal(v.at(-1),0,'PBO byte offset must be zero');calls.push(['readPixels',...v]);};
 gl.fenceSync=(...v)=>{calls.push(['fenceSync',...v]);return make('Sync');};
 gl.flush=()=>calls.push(['flush']);
 gl.clientWaitSync=(sync,flags,timeout)=>{assert.equal(flags,0);assert.equal(timeout,0,'poll must never wait');calls.push(['clientWaitSync',sync]);return waits.shift()??gl.TIMEOUT_EXPIRED;};
 gl.getBufferSubData=(target,offset,pixels)=>{assert(gl.packBuffer);assert.equal(offset,0);assert.equal(pixels.length,particleCount*4);pixels.set([255,143,0,255]);calls.push(['getBufferSubData']);};
 gl.deleteSync=object=>{assert(!deleted.includes(object),'sync deleted twice');deleted.push(object);calls.push(['deleteSync']);};
 gl.isContextLost=()=>gl.lost;
 gl.useProgram=()=>{throw Error('helper must not change program');};gl.bindVertexArray=()=>{throw Error('helper must not change VAO');};
 return gl;
}
function create(gl,options){const window={};vm.runInNewContext(source,{window,Uint8Array,Array,Number,Math,Error});return window.createCavernVisibility(gl,'uProbe',options);}
const sample=(now=0,camera=[1,2,3])=>({now,camera,sceneTime:4.2,width:800,height:600});
const count=(gl,name)=>gl.calls.filter(c=>c[0]===name).length;

test('constructor allocates a 12×1 RGBA8 attachment and 48-byte PBO, preserving bindings',()=>{
 const gl=fakeGL();gl.framebuffer={old:'fbo'};gl.texture={old:'texture'};gl.packBuffer={old:'pbo'};const before=[gl.framebuffer,gl.texture,gl.packBuffer];
 const h=create(gl);assert.deepEqual([gl.framebuffer,gl.texture,gl.packBuffer],before);
 const texture=gl.calls.find(c=>c[0]==='texImage2D');assert.deepEqual(texture.slice(1),[gl.TEXTURE_2D,0,gl.RGBA8,12,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null]);
 assert(gl.calls.some(c=>c[0]==='bufferData'&&c[1]===gl.PIXEL_PACK_BUFFER&&c[2]===48&&c[3]===gl.STREAM_READ));h.dispose();
});
test('submit restores scene state and timeout polls never read GPU data',()=>{
 const gl=fakeGL(),h=create(gl);assert.equal(h.submit(sample()),true);
 assert.equal(gl.probe,0);assert.equal(gl.framebuffer,null);assert.equal(gl.packBuffer,null);assert.deepEqual(gl.viewportValue,[0,0,800,600]);assert.equal(gl.program,'scene-program');assert.equal(gl.vao,'scene-vao');
 assert.equal(count(gl,'readPixels'),1);assert.equal(count(gl,'flush'),1);assert.equal(h.poll(.02),null);assert.equal(count(gl,'getBufferSubData'),0);h.dispose();
});
test('ready fence permits one readback and returns copied sample metadata',()=>{
 const gl=fakeGL(),h=create(gl),camera=[1,2,3];h.submit(sample(2,camera));camera[0]=999;gl.waits.push(gl.CONDITION_SATISFIED);
 const result=h.poll(2.2);assert(result.pixels instanceof Uint8Array);assert.equal(result.pixels.length,48);assert.deepEqual(Array.from(result.pixels.slice(0,4)),[255,143,0,255]);
 assert.deepEqual(Array.from(result.camera),[1,2,3]);assert.equal(result.sceneTime,4.2);assert.equal(result.sampledAt,2);assert.equal(gl.packBuffer,null);assert.equal(count(gl,'getBufferSubData'),1);assert.equal(count(gl,'deleteSync'),1);
 assert.equal(h.poll(2.3),result);assert.equal(count(gl,'getBufferSubData'),1);h.dispose();
});
test('only one probe can be pending and submissions are limited to 120 ms',()=>{
 const gl=fakeGL(),h=create(gl);assert(h.submit(sample(0)));assert.equal(h.submit(sample(.2)),false);assert.equal(count(gl,'drawArrays'),1);
 gl.waits.push(gl.ALREADY_SIGNALED);h.poll(.02);assert.equal(h.submit(sample(.1)),false);assert(h.submit(sample(.12)));assert.equal(count(gl,'drawArrays'),2);h.dispose();
});
test('pending polls retain only a completed result younger than 800 ms',()=>{
 const gl=fakeGL(),h=create(gl);h.submit(sample(0));gl.waits.push(gl.ALREADY_SIGNALED);const first=h.poll(.01);h.submit(sample(.2));
 assert.equal(h.poll(.7),first);assert.equal(h.poll(.81),null);assert.equal(h.poll(.75),null,'expired result must be cleared');
 gl.waits.push(gl.CONDITION_SATISFIED);assert.equal(h.poll(.9).sampledAt,.2);h.dispose();
});
test('reset removes pending/results, allows an immediate new sample, and dispose is idempotent',()=>{
 const gl=fakeGL(),h=create(gl);h.submit(sample(0));h.reset();assert.equal(count(gl,'deleteSync'),1);assert.equal(h.poll(.01),null);assert(h.submit(sample(.01)));
 h.dispose();assert.equal(count(gl,'deleteSync'),2);const deletes=gl.deleted.length;h.dispose();h.reset();assert.equal(gl.deleted.length,deletes);assert.equal(h.submit(sample(1)),false);assert.equal(h.poll(1),null);
 assert.equal(gl.deleted.filter(o=>o.kind==='Texture').length,1);assert.equal(gl.deleted.filter(o=>o.kind==='Framebuffer').length,1);assert.equal(gl.deleted.filter(o=>o.kind==='Buffer').length,1);
});
test('WAIT_FAILED clears sync and last result without throwing',()=>{
 const gl=fakeGL(),h=create(gl);h.submit(sample());gl.waits.push(gl.ALREADY_SIGNALED);h.poll(.01);h.submit(sample(.2));gl.waits.push(gl.WAIT_FAILED);assert.equal(h.poll(.21),null);assert(h.submit(sample(.22)));h.dispose();
});
test('framebuffer failure cleans all allocated resources and restores original bindings',()=>{
 const gl=fakeGL({complete:false});const original={old:true};gl.texture=original;assert.throws(()=>create(gl),/framebuffer/i);
 assert.equal(gl.texture,original);assert.equal(gl.framebuffer,null);assert.equal(gl.packBuffer,null);assert.equal(gl.deleted.length,gl.created.length);
});
test('context loss releases GPU resources and subsequent loop calls are harmless',()=>{
 const gl=fakeGL(),h=create(gl);h.submit(sample());gl.lost=true;assert.equal(h.poll(.1),null);assert.equal(gl.deleted.length,gl.created.length);
 assert.equal(h.submit(sample(1)),false);h.reset();h.dispose();assert.equal(h.poll(2),null);
});
test('submission errors still restore viewport/probe and release partial work',()=>{
 const gl=fakeGL(),h=create(gl);gl.failDraw=true;assert.equal(h.submit(sample()),false);assert.equal(gl.probe,0);assert.deepEqual(gl.viewportValue,[0,0,800,600]);assert.equal(gl.framebuffer,null);assert.equal(gl.packBuffer,null);assert.equal(gl.deleted.length,gl.created.length);assert.equal(h.poll(1),null);h.dispose();
});
test('64-slot probe retains immutable identity, position and revision metadata',()=>{
 const gl=fakeGL({count:64}),h=create(gl,{count:64}),ids=[101,303,777],positions=[[1,2,3],[2,3,4],[3,4,5]];
 assert(h.submit({...sample(1),ids,positions,revision:9}));ids[0]=999;positions[0][0]=999;
 gl.waits.push(gl.CONDITION_SATISFIED);const result=h.poll(1.1);
 assert.equal(result.pixels.length,256);assert.deepEqual(Array.from(result.ids),[101,303,777]);
 assert.equal(result.positions[0][0],1);assert.equal(result.revision,9);h.dispose();
});
test('dynamic probe rejects duplicate IDs and malformed slot positions before drawing',()=>{
 const gl=fakeGL({count:64}),h=create(gl,64);
 assert.equal(h.submit({...sample(1),ids:[9,9]}),false);
 assert.equal(h.submit({...sample(1),ids:[9],positions:[[1,2]]}),false);
 assert.equal(h.submit({...sample(1),ids:[9],positions:[[1,2,3],[4,5,6]]}),false);
 assert.equal(count(gl,'drawArrays'),0);h.dispose();
 assert.throws(()=>create(fakeGL(),{count:65}),/count/);
});
let failed=0;for(const [name,run]of cases){try{run();console.log('OK:',name);}catch(error){failed++;console.error('FAIL:',name,'—',error.message);}}console.log((cases.length-failed)+' passed, '+failed+' failed');if(failed)process.exitCode=1;
