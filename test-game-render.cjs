'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'game-render.js'),'utf8');
function fakeGL(){
 const gl={};
 for(const key of ['TEXTURE_BINDING_2D','DRAW_FRAMEBUFFER_BINDING','READ_FRAMEBUFFER_BINDING','TEXTURE_2D','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','TEXTURE_WRAP_S','TEXTURE_WRAP_T','NEAREST','CLAMP_TO_EDGE','RGBA8','RGBA','UNSIGNED_BYTE','FRAMEBUFFER','DRAW_FRAMEBUFFER','READ_FRAMEBUFFER','COLOR_ATTACHMENT0','FRAMEBUFFER_COMPLETE','CURRENT_PROGRAM','VERTEX_ARRAY_BINDING','VIEWPORT','PIXEL_PACK_BUFFER_BINDING','PIXEL_PACK_BUFFER','COLOR_WRITEMASK','BLEND','DEPTH_TEST','CULL_FACE','SCISSOR_TEST','DITHER','PACK_ALIGNMENT','PACK_ROW_LENGTH','PACK_SKIP_PIXELS','PACK_SKIP_ROWS','TRIANGLES'])gl[key]=key;
 const state={texture:'old-texture',draw:'old-draw',read:'old-read',program:'post',vao:'old-vao',viewport:[2,3,640,360],pack:'old-pack',mask:[true,false,true,false],caps:new Map([[gl.BLEND,true],[gl.DEPTH_TEST,false],[gl.CULL_FACE,true],[gl.SCISSOR_TEST,true],[gl.DITHER,true]]),stores:new Map([[gl.PACK_ALIGNMENT,8],[gl.PACK_ROW_LENGTH,4],[gl.PACK_SKIP_PIXELS,2],[gl.PACK_SKIP_ROWS,1]])};
 const uniforms={uProbe:0,uPickUV:[.2,.3]},calls=[],deleted=[];let index=0;
 gl.state=state;gl.uniforms=uniforms;gl.calls=calls;gl.deleted=deleted;gl.lost=false;gl.hit=4;gl.failRead=false;
 const keys={TEXTURE_BINDING_2D:'texture',DRAW_FRAMEBUFFER_BINDING:'draw',READ_FRAMEBUFFER_BINDING:'read',CURRENT_PROGRAM:'program',VERTEX_ARRAY_BINDING:'vao',VIEWPORT:'viewport',PIXEL_PACK_BUFFER_BINDING:'pack',COLOR_WRITEMASK:'mask'};
 gl.getParameter=p=>p in keys?state[keys[p]]:state.stores.get(p);
 gl.getUniformLocation=(p,name)=>name;
 gl.getUniform=(p,name)=>uniforms[name];
 gl.isContextLost=()=>gl.lost;
 for(const kind of ['Texture','Framebuffer','VertexArray']){
  gl['create'+kind]=()=>kind+(++index);
  gl['delete'+kind]=object=>{assert(!deleted.includes(object));deleted.push(object);};
 }
 gl.bindTexture=(target,value)=>state.texture=value;
 gl.bindFramebuffer=(target,value)=>{if(target!==gl.READ_FRAMEBUFFER)state.draw=value;if(target!==gl.DRAW_FRAMEBUFFER)state.read=value;};
 for(const name of ['texParameteri','texImage2D','framebufferTexture2D'])gl[name]=(...args)=>calls.push([name,...args]);
 gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_COMPLETE;
 gl.useProgram=p=>state.program=p;gl.bindVertexArray=v=>state.vao=v;
 gl.uniform1i=(name,v)=>{assert.equal(state.program,'scene');uniforms[name]=v;};
 gl.uniform4fv=(name,v)=>{assert.equal(state.program,'scene');uniforms[name]=Array.from(v);};
 gl.uniform2f=(name,x,y)=>{assert.equal(state.program,'scene');uniforms[name]=[x,y];};
 gl.uniform2fv=(name,values)=>{assert.equal(state.program,'scene');uniforms[name]=Array.from(values);};
 gl.viewport=(...values)=>state.viewport=values;
 gl.bindBuffer=(target,value)=>state.pack=value;
 gl.colorMask=(...values)=>state.mask=values;
 gl.isEnabled=key=>state.caps.get(key);
 gl.enable=key=>state.caps.set(key,true);gl.disable=key=>state.caps.set(key,false);
 gl.pixelStorei=(key,value)=>state.stores.set(key,value);
 gl.drawArrays=()=>{
  assert.equal(state.program,'scene');assert.equal(uniforms.uProbe,2);assert.deepEqual(state.viewport,[0,0,1,1]);assert.equal(state.pack,null);
  assert([...state.caps.values()].every(v=>v===false));assert.deepEqual(state.mask,[true,true,true,true]);
  calls.push(['pick',...uniforms.uPickUV]);
 };
 gl.readPixels=(...args)=>{if(gl.failRead)throw Error('GPU read failure');args.at(-1).set([gl.hit,0,0,255]);};
 return gl;
}
function create(gl){const window={};vm.runInNewContext(source,{window,Float32Array,Uint8Array,Array,Number,Math,Error,Set});return window.createCavernGameRenderer(gl,'scene',{probeLocation:'uProbe'});}
const saved=gl=>JSON.stringify({...gl.state,caps:[...gl.state.caps],stores:[...gl.state.stores],probe:gl.uniforms.uProbe,pick:gl.uniforms.uPickUV});
const particle=(id=20)=>({id,position:[.1,1.8,-.4],size:.025,pulse:.9,seed:.7,alpha:.8,generation:1,trackable:true});
{
 const gl=fakeGL(),before=saved(gl),r=create(gl);assert.equal(saved(gl),before,'constructor restores GL bindings');
 const result=r.upload({particles:[particle(),particle(27)]},true);assert.equal(result.count,2);assert.deepEqual(Array.from(result.ids),[20,27]);
 assert.equal(gl.state.program,'post');assert.equal(gl.uniforms.uGameOn,1);assert.equal(gl.uniforms.uGameCount,2);
 assert.equal(gl.uniforms['uGamePosition[0]'].length,256);assert.equal(gl.uniforms['uGameAppearance[0]'][3],1);
 assert(Math.abs(gl.uniforms['uGamePosition[0]'][1]-1.8)<1e-6);
 r.upload(null,false);assert.equal(gl.uniforms.uGameOn,0);assert.equal(gl.uniforms.uGameCount,0);assert.equal(gl.state.program,'post');
 assert.throws(()=>r.upload({particles:[particle(),particle()]},true),/Invalid/);
 assert.throws(()=>r.upload({particles:Array.from({length:65},(_,i)=>particle(i))},true),/64/);
 assert.throws(()=>r.upload({particles:[{...particle(),position:[NaN,0,0]}]},true),/Invalid/);
 r.dispose();r.dispose();assert.equal(gl.deleted.length,3);
}
{
 const gl=fakeGL(),r=create(gl),before=saved(gl);
 assert.equal(r.pickCrystal({x:100,y:50,width:400,height:200}),3);
 assert.deepEqual(gl.calls.filter(c=>c[0]==='pick').at(-1),['pick',.25,.75]);
 assert.equal(saved(gl),before,'pick restores FBOs, PBO, pack state, viewport, program, VAO, caps, mask, uniforms');
 gl.hit=0;assert.equal(r.pickCrystal({x:200,y:100,width:400,height:200}),null);assert.equal(saved(gl),before);
 gl.failRead=true;assert.equal(r.pickCrystal({x:20,y:20,width:400,height:200}),null);assert.equal(saved(gl),before,'failed read restores all state');
 const draws=gl.calls.length;assert.equal(r.pickCrystal({x:-1,y:20,width:400,height:200}),null);assert.equal(r.pickCrystal({x:20,y:20,width:0,height:200}),null);assert.equal(gl.calls.length,draws);
 gl.lost=true;assert.equal(r.pickCrystal({x:20,y:20,width:400,height:200}),null);r.dispose();assert.equal(gl.deleted.length,3);
}
console.log('Game GPU upload, 64-slot bounds, stable IDs, exact pick decoding and full GL state restoration passed.');
