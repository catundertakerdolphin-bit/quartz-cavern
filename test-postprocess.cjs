const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const sourcePath=path.join(__dirname,'postprocess.js'),shaderPath=path.join(__dirname,'postprocess.glsl');
assert(fs.existsSync(sourcePath)&&fs.existsSync(shaderPath),'postprocess.js and postprocess.glsl must implement the post pipeline');
const source=fs.readFileSync(sourcePath,'utf8'),fragment=fs.readFileSync(shaderPath,'utf8'),cases=[];
function test(name,run){cases.push([name,run]);}
function fakeGL({incomplete=false,compileFails=false}={}){
 let identity=0;const created=[],deleted=[],calls=[],draws=[],textures=new Map(),samplers=new Map(),attached=new Map(),uniforms={};
 const gl={FRAMEBUFFER:0x8D40,FRAMEBUFFER_BINDING:0x8CA6,FRAMEBUFFER_COMPLETE:0x8CD5,COLOR_ATTACHMENT0:0x8CE0,TEXTURE_2D:0x0DE1,TEXTURE_BINDING_2D:0x8069,TEXTURE0:0x84C0,ACTIVE_TEXTURE:0x84E0,SAMPLER_BINDING:0x8919,
  TEXTURE_MIN_FILTER:0x2801,TEXTURE_MAG_FILTER:0x2800,TEXTURE_WRAP_S:0x2802,TEXTURE_WRAP_T:0x2803,LINEAR:0x2601,CLAMP_TO_EDGE:0x812F,RGBA8:0x8058,RGBA:0x1908,UNSIGNED_BYTE:0x1401,
  CURRENT_PROGRAM:0x8B8D,VERTEX_ARRAY_BINDING:0x85B5,VERTEX_SHADER:0x8B31,FRAGMENT_SHADER:0x8B30,COMPILE_STATUS:0x8B81,LINK_STATUS:0x8B82,MAX_TEXTURE_SIZE:0x0D33,VIEWPORT:0x0BA2,COLOR_WRITEMASK:0x0C23,
  BLEND:0x0BE2,DEPTH_TEST:0x0B71,CULL_FACE:0x0B44,SCISSOR_TEST:0x0C11,TRIANGLES:4,
  created,deleted,calls,draws,textures,samplers,attached,uniforms,lost:false,failDrawAt:0,program:{main:true},vao:{mainVao:true},framebuffer:null,active:0x84C0+3,viewportValue:[0,0,640,360],mask:[true,false,true,false]};
 const enabled=new Set([gl.BLEND,gl.CULL_FACE,gl.SCISSOR_TEST]);gl.enabled=enabled;
 for(const n of [0,1,3]){textures.set(gl.TEXTURE0+n,{externalTexture:n});samplers.set(n,{externalSampler:n});}
 const make=kind=>{const object={kind,id:++identity};created.push(object);return object;};
 for(const kind of ['Shader','Program','VertexArray','Texture','Framebuffer']){
  gl['create'+kind]=()=>make(kind);gl['delete'+kind]=object=>{assert(!deleted.includes(object),kind+' deleted twice');deleted.push(object);};
 }
 gl.shaderSource=(shader,text)=>shader.source=text;gl.compileShader=()=>{};gl.getShaderParameter=()=>!compileFails;gl.getShaderInfoLog=()=>'test compile failure';gl.attachShader=()=>{};gl.linkProgram=()=>{};gl.getProgramParameter=()=>true;gl.getProgramInfoLog=()=>'';
 gl.getUniformLocation=(program,name)=>name;
 gl.uniform1i=(name,value)=>uniforms[name]=value;gl.uniform1f=(name,value)=>uniforms[name]=value;gl.uniform2f=(name,x,y)=>uniforms[name]=[x,y];
 gl.useProgram=program=>gl.program=program;gl.bindVertexArray=vao=>gl.vao=vao;
 gl.activeTexture=unit=>gl.active=unit;gl.bindTexture=(target,texture)=>textures.set(gl.active,texture);gl.bindSampler=(unit,sampler)=>samplers.set(unit,sampler);
 gl.bindFramebuffer=(target,framebuffer)=>gl.framebuffer=framebuffer;
 gl.texParameteri=(...args)=>calls.push(['texParameteri',...args]);gl.texImage2D=(...args)=>calls.push(['texImage2D',...args]);
 gl.framebufferTexture2D=(target,attachment,textarget,texture)=>attached.set(gl.framebuffer,texture);
 gl.checkFramebufferStatus=()=>incomplete?0x8CD6:gl.FRAMEBUFFER_COMPLETE;
 gl.viewport=(...args)=>gl.viewportValue=args;gl.isContextLost=()=>gl.lost;
 gl.isEnabled=cap=>enabled.has(cap);gl.enable=cap=>enabled.add(cap);gl.disable=cap=>enabled.delete(cap);gl.colorMask=(...args)=>gl.mask=args;
 gl.getParameter=p=>p===gl.CURRENT_PROGRAM?gl.program:p===gl.VERTEX_ARRAY_BINDING?gl.vao:p===gl.FRAMEBUFFER_BINDING?gl.framebuffer:p===gl.ACTIVE_TEXTURE?gl.active:p===gl.TEXTURE_BINDING_2D?textures.get(gl.active)??null:p===gl.SAMPLER_BINDING?samplers.get(gl.active-gl.TEXTURE0)??null:p===gl.MAX_TEXTURE_SIZE?8192:p===gl.VIEWPORT?gl.viewportValue.slice():p===gl.COLOR_WRITEMASK?gl.mask.slice():null;
 gl.drawArrays=(mode,first,count)=>{
  assert.equal(mode,gl.TRIANGLES);assert.equal(first,0);assert.equal(count,3);assert.equal(gl.program?.kind,'Program');assert.equal(gl.vao?.kind,'VertexArray');
  const target=attached.get(gl.framebuffer);if(target){assert.notEqual(textures.get(gl.TEXTURE0),target,'source texture cannot be its own render target');assert.notEqual(textures.get(gl.TEXTURE0+1),target,'bloom sampler cannot feed back into target');}
  assert.equal(samplers.get(0),null);assert.equal(samplers.get(1),null);assert.equal(enabled.size,0);assert.deepEqual(gl.mask,[true,true,true,true]);
  draws.push({stage:uniforms.uStage,viewport:gl.viewportValue.slice(),direction:uniforms.uDirection?.slice(),res:uniforms.uRes?.slice(),framebuffer:gl.framebuffer,source:textures.get(gl.TEXTURE0),bloom:textures.get(gl.TEXTURE0+1),diffusion:uniforms.uDiffusion,dispersion:uniforms.uDispersion,time:uniforms.uTime});
  if(draws.length===gl.failDrawAt)throw Error('test draw failure');
 };
 return gl;
}
function create(gl){const window={};vm.runInNewContext(source,{window,Number,Math,Array,Error});return window.createCavernPost(gl,fragment);}
function snapshot(gl){return {program:gl.program,vao:gl.vao,active:gl.active,textures:[...gl.textures],samplers:[...gl.samplers],enabled:[...gl.enabled].sort(),mask:gl.mask.slice()};}
function checkRestored(gl,before,width,height){assert.deepEqual(snapshot(gl),before);assert.equal(gl.framebuffer,null);assert.deepEqual(gl.viewportValue,[0,0,width,height]);}
const frame=(width=803,height=451)=>({width,height,time:2.5,moon:.4,diffusion:.65,dispersion:.3,dust:.4,reduced:false});

test('extract, horizontal blur, vertical blur and composite preserve main GL state',()=>{
 const gl=fakeGL(),before=snapshot(gl),post=create(gl);assert.equal(post.begin(803,451),true);const sceneFramebuffer=gl.framebuffer;assert(sceneFramebuffer);assert.equal(gl.program,before.program);assert.equal(gl.vao,before.vao);
 post.present(frame());assert.deepEqual(gl.draws.map(d=>d.stage),[0,1,1,2]);assert.deepEqual(gl.draws.map(d=>d.viewport),[[0,0,201,113],[0,0,201,113],[0,0,201,113],[0,0,803,451]]);
 assert.deepEqual(gl.draws[1].direction,[1/201,0]);assert.deepEqual(gl.draws[2].direction,[0,1/113]);assert(gl.draws.every(d=>d.res[0]===803&&d.res[1]===451));assert.equal(gl.draws[3].source,gl.attached.get(sceneFramebuffer));assert.equal(gl.draws[3].framebuffer,null);checkRestored(gl,before,803,451);post.dispose();
});
test('resizing reuses exactly three textures/FBOs and does not recompile the program',()=>{
 const gl=fakeGL(),post=create(gl);post.begin(800,450);post.present(frame(800,450));const allocated=gl.created.length,uploads=gl.calls.filter(c=>c[0]==='texImage2D').length;
 post.begin(800,450);post.present(frame(800,450));assert.equal(gl.calls.filter(c=>c[0]==='texImage2D').length,uploads);
 post.begin(390,844);post.present(frame(390,844));assert.equal(gl.created.length,allocated);assert.equal(gl.created.filter(x=>x.kind==='Texture').length,3);assert.equal(gl.created.filter(x=>x.kind==='Framebuffer').length,3);assert.equal(gl.created.filter(x=>x.kind==='Program').length,1);assert.equal(gl.calls.filter(c=>c[0]==='texImage2D').length,uploads+3);post.dispose();
});
test('controls clamp safely, reduced motion freezes post time, and invalid sizes do not allocate',()=>{
 const gl=fakeGL(),post=create(gl);const allocated=gl.created.length;assert.equal(post.begin(0,400),false);assert.equal(post.begin(9000,400),false);assert.equal(gl.created.length,allocated);
 post.begin(640,400);post.present({...frame(640,400),diffusion:9,dispersion:-5,reduced:true});assert(gl.draws.every(d=>d.diffusion===1&&d.dispersion===0&&d.time===0));post.dispose();
});
test('compile errors report their log and release every allocated object',()=>{
 const gl=fakeGL({compileFails:true});assert.throws(()=>create(gl),/compile.*test compile failure/is);assert.equal(gl.deleted.length,gl.created.length);
});
test('incomplete framebuffer cleanly disables begin and preserves caller state',()=>{
 const gl=fakeGL({incomplete:true}),before=snapshot(gl),post=create(gl);assert.equal(post.begin(640,400),false);assert.deepEqual(snapshot(gl),before);assert.equal(gl.framebuffer,null);assert.equal(gl.deleted.length,gl.created.length);assert.equal(post.begin(640,400),false);post.dispose();
});
test('presentation errors restore main state and clean resources before reaching the caller',()=>{
 const gl=fakeGL(),before=snapshot(gl),post=create(gl);post.begin(640,400);gl.failDrawAt=2;assert.throws(()=>post.present(frame(640,400)),/test draw failure/);checkRestored(gl,before,640,400);assert.equal(gl.deleted.length,gl.created.length);assert.equal(post.begin(640,400),false);post.dispose();
});
test('state-capture failure releases the scene framebuffer before falling back',()=>{
 const gl=fakeGL(),before=snapshot(gl),post=create(gl);post.begin(640,400);const get=gl.getParameter;gl.getParameter=p=>{if(p===gl.COLOR_WRITEMASK)throw Error('test state capture failure');return get(p);};
 assert.throws(()=>post.present(frame(640,400)),/test state capture failure/);checkRestored(gl,before,640,400);assert.equal(gl.deleted.length,gl.created.length);post.dispose();
});
test('context loss and repeated disposal release all resources without further draws',()=>{
 const gl=fakeGL(),post=create(gl);post.begin(640,400);gl.lost=true;assert.equal(post.begin(640,400),false);assert.equal(gl.deleted.length,gl.created.length);const count=gl.deleted.length;post.dispose();post.dispose();assert.equal(gl.deleted.length,count);post.present(frame(640,400));assert.equal(gl.draws.length,0);
});
let failed=0;for(const [name,run]of cases){try{run();console.log('OK:',name);}catch(error){failed++;console.error('FAIL:',name,'—',error.message);}}console.log((cases.length-failed)+' passed, '+failed+' failed');if(failed)process.exitCode=1;
