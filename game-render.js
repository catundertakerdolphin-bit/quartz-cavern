/* Dynamic particle uploads and exact crystal picking for the cavern program.
 * pickCrystal coordinates are CSS pixels, top-left origin. The 1×1 pick uses
 * the scene's current camera/resolution and returns a crystal ID or null.
 */
(function (global) {
  'use strict';
  global.createCavernGameRenderer = function createCavernGameRenderer(gl, program, options = {}) {
    if (!gl || !program || typeof gl.createVertexArray !== 'function') throw new Error('Game rendering requires WebGL 2');
    const maxParticles=64, safely=fn=>{try{fn();}catch(_){}};
    const uniforms=Object.fromEntries(['uGameOn','uGameCount','uGamePosition[0]','uGameAppearance[0]','uPickUV','uProbe'].map(name=>[name,gl.getUniformLocation(program,name)]));
    if(options.probeLocation!=null)uniforms.uProbe=options.probeLocation;
    if(Object.values(uniforms).some(value=>value==null))throw new Error('Game shader uniforms unavailable');
    let texture=null, framebuffer=null, vao=null, disposed=false;
    const positionData=new Float32Array(maxParticles*4), appearanceData=new Float32Array(maxParticles*4), pixel=new Uint8Array(4);
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    function dispose(){
      if(disposed)return;disposed=true;
      if(texture)safely(()=>gl.deleteTexture(texture));
      if(framebuffer)safely(()=>gl.deleteFramebuffer(framebuffer));
      if(vao)safely(()=>gl.deleteVertexArray(vao));
      texture=framebuffer=vao=null;
    }
    const original={texture:gl.getParameter(gl.TEXTURE_BINDING_2D),draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)};
    try{
      if(gl.isContextLost())throw new Error('Cannot create game renderer on a lost context');
      texture=gl.createTexture();framebuffer=gl.createFramebuffer();vao=gl.createVertexArray();
      if(!texture||!framebuffer||!vao)throw new Error('Could not allocate crystal pick resources');
      gl.bindTexture(gl.TEXTURE_2D,texture);
      for(const [key,value]of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,key,value);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('Crystal pick framebuffer incomplete');
    }catch(error){dispose();throw error;}
    finally{
      safely(()=>gl.bindTexture(gl.TEXTURE_2D,original.texture));
      safely(()=>gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,original.draw));
      safely(()=>gl.bindFramebuffer(gl.READ_FRAMEBUFFER,original.read));
    }
    function upload(snapshot,on){
      if(disposed||gl.isContextLost())return {count:0,ids:[]};
      const particles=on?(Array.isArray(snapshot)?snapshot:snapshot?.particles):[];
      if(!Array.isArray(particles)||particles.length>maxParticles)throw new Error('Particle snapshot must contain at most 64 particles');
      const ids=[],seen=new Set();positionData.fill(0);appearanceData.fill(0);
      particles.forEach((p,slot)=>{
        if(!p||!Number.isSafeInteger(p.id)||p.id<0||seen.has(p.id)||!Array.isArray(p.position)||p.position.length!==3||!p.position.every(Number.isFinite)||![p.size,p.pulse,p.seed,p.alpha,p.generation].every(Number.isFinite))throw new Error('Invalid particle snapshot');
        ids.push(p.id);seen.add(p.id);
        positionData.set([...p.position,clamp(p.size,.001,.2)],slot*4);
        appearanceData.set([clamp(p.pulse,0,4),clamp(p.seed,0,1),clamp(p.alpha,0,1),clamp(p.generation,0,2)],slot*4);
      });
      const previous=gl.getParameter(gl.CURRENT_PROGRAM);
      try{
        gl.useProgram(program);
        gl.uniform1i(uniforms.uGameOn,on?1:0);gl.uniform1i(uniforms.uGameCount,particles.length);
        if(on){gl.uniform4fv(uniforms['uGamePosition[0]'],positionData);gl.uniform4fv(uniforms['uGameAppearance[0]'],appearanceData);}
      }finally{safely(()=>gl.useProgram(previous));}
      return {count:particles.length,ids};
    }
    function pickCrystal({x,y,width,height}={}){
      if(disposed||gl.isContextLost()||![x,y,width,height].every(Number.isFinite)||width<=0||height<=0||x<0||y<0||x>=width||y>=height)return null;
      const state={
        draw:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),
        program:gl.getParameter(gl.CURRENT_PROGRAM),vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING),
        viewport:Array.from(gl.getParameter(gl.VIEWPORT)),pack:gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING),
        mask:Array.from(gl.getParameter(gl.COLOR_WRITEMASK)),probe:gl.getUniform(program,uniforms.uProbe),pick:gl.getUniform(program,uniforms.uPickUV),
        caps:[gl.BLEND,gl.DEPTH_TEST,gl.CULL_FACE,gl.SCISSOR_TEST,gl.DITHER].map(cap=>[cap,gl.isEnabled(cap)]),
        stores:[gl.PACK_ALIGNMENT,gl.PACK_ROW_LENGTH,gl.PACK_SKIP_PIXELS,gl.PACK_SKIP_ROWS].map(key=>[key,gl.getParameter(key)])
      };
      try{
        gl.useProgram(program);gl.bindVertexArray(vao);gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.viewport(0,0,1,1);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
        for(const [cap]of state.caps)gl.disable(cap);
        gl.colorMask(true,true,true,true);
        for(const [key]of state.stores)gl.pixelStorei(key,key===gl.PACK_ALIGNMENT?1:0);
        gl.uniform1i(uniforms.uProbe,2);gl.uniform2f(uniforms.uPickUV,x/width,1-y/height);
        gl.drawArrays(gl.TRIANGLES,0,3);pixel.fill(0);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return pixel[0]>0?pixel[0]-1:null;
      }catch(_){return null;}
      finally{
        safely(()=>gl.uniform1i(uniforms.uProbe,state.probe??0));
        safely(()=>gl.uniform2fv(uniforms.uPickUV,state.pick||[0,0]));
        for(const [key,value]of state.stores)safely(()=>gl.pixelStorei(key,value));
        safely(()=>gl.bindBuffer(gl.PIXEL_PACK_BUFFER,state.pack));
        safely(()=>gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,state.draw));safely(()=>gl.bindFramebuffer(gl.READ_FRAMEBUFFER,state.read));
        safely(()=>gl.viewport(...state.viewport));safely(()=>gl.colorMask(...state.mask));
        for(const [cap,enabled]of state.caps)safely(()=>enabled?gl.enable(cap):gl.disable(cap));
        safely(()=>gl.bindVertexArray(state.vao));safely(()=>gl.useProgram(state.program));
      }
    }
    return {upload,pickCrystal,dispose};
  };
})(window);
