/* Four-pass WebGL 2 bloom/composite. No render loop or external dependencies.
 * begin/present dimensions are native scene pixels. Scene alpha is a material
 * mask, not opacity. UI and tracking should be drawn after present().
 */
(function (global) {
  'use strict';
  global.createCavernPost = function createCavernPost(gl, fragmentSource) {
    if (!gl || typeof gl.createVertexArray !== 'function' || !fragmentSource) throw new Error('Cavern post requires WebGL 2 and a fragment shader');
    let program = null, vao = null, shaders = [], targets = [], uniforms = {};
    let width = 0, height = 0, ready = false, disposed = false;
    const maximum = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
    const safely = fn => { try { fn(); } catch (_) { /* Also used after context loss. */ } };
    const amount = value => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    const validSize = (w, h) => Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= maximum && h <= maximum;

    function dispose() {
      if (disposed) return;
      disposed = true; ready = false;
      for (const target of targets) {
        if (target.texture) safely(() => gl.deleteTexture(target.texture));
        if (target.framebuffer) safely(() => gl.deleteFramebuffer(target.framebuffer));
      }
      targets = [];
      for (const shader of shaders) safely(() => gl.deleteShader(shader));
      shaders = [];
      if (vao) safely(() => gl.deleteVertexArray(vao));
      if (program) safely(() => gl.deleteProgram(program));
      vao = program = null;
    }
    function compile(kind, source, label) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('Could not allocate ' + label);
      shaders.push(shader); gl.shaderSource(shader, source.trim()); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(label + ' compile failed: ' + gl.getShaderInfoLog(shader));
      return shader;
    }
    try {
      if (gl.isContextLost()) throw new Error('Cavern post cannot use a lost context');
      const vertex = compile(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2))*2.-1.,0.,1.);}', 'Post vertex shader');
      const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource, 'Post fragment shader');
      program = gl.createProgram();
      if (!program) throw new Error('Could not allocate post program');
      gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Post program link failed: ' + gl.getProgramInfoLog(program));
      vao = gl.createVertexArray();
      if (!vao) throw new Error('Could not allocate post vertex array');
      uniforms = Object.fromEntries(['uScene','uBloom','uRes','uStage','uDirection','uDiffusion','uDispersion','uMoon','uTime'].map(name => [name, gl.getUniformLocation(program, name)]));
      for (const shader of shaders) gl.deleteShader(shader);
      shaders = [];
    } catch (error) { dispose(); throw error; }

    function allocate(w, h) {
      while (targets.length < 3) {
        const target = {texture:null, framebuffer:null, width:0, height:0};
        targets.push(target);
        target.texture = gl.createTexture(); target.framebuffer = gl.createFramebuffer();
        if (!target.texture || !target.framebuffer) throw new Error('Could not allocate post framebuffer resources');
        gl.bindTexture(gl.TEXTURE_2D, target.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i], tw = i ? Math.ceil(w / 4) : w, th = i ? Math.ceil(h / 4) : h;
        if (target.width === tw && target.height === th) continue;
        gl.bindTexture(gl.TEXTURE_2D, target.texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Post framebuffer is incomplete');
        target.width = tw; target.height = th;
      }
    }
    function begin(w, h) {
      ready = false;
      if (disposed) return false;
      if (gl.isContextLost()) { dispose(); return false; }
      if (!validSize(w, h)) return false;
      const previousFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
      try {
        allocate(w, h); width = w; height = h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].framebuffer);
        gl.viewport(0, 0, width, height); ready = true;
        return true;
      } catch (_) { dispose(); return false; }
      finally {
        safely(() => gl.bindTexture(gl.TEXTURE_2D, previousTexture));
        if (!ready) safely(() => gl.bindFramebuffer(gl.FRAMEBUFFER, previousFramebuffer));
      }
    }
    function capture() {
      const state = {program:gl.getParameter(gl.CURRENT_PROGRAM), vao:gl.getParameter(gl.VERTEX_ARRAY_BINDING), active:gl.getParameter(gl.ACTIVE_TEXTURE), units:[], mask:Array.from(gl.getParameter(gl.COLOR_WRITEMASK)), caps:[]};
      for (const cap of [gl.BLEND,gl.DEPTH_TEST,gl.CULL_FACE,gl.SCISSOR_TEST]) state.caps.push([cap,gl.isEnabled(cap)]);
      try {
        for (let unit = 0; unit < 2; unit++) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          state.units.push({texture:gl.getParameter(gl.TEXTURE_BINDING_2D), sampler:gl.getParameter(gl.SAMPLER_BINDING)});
        }
      } finally { gl.activeTexture(state.active); }
      return state;
    }
    function restore(state) {
      for (let unit = 0; unit < state.units.length; unit++) {
        safely(() => gl.activeTexture(gl.TEXTURE0 + unit));
        safely(() => gl.bindTexture(gl.TEXTURE_2D, state.units[unit].texture));
        safely(() => gl.bindSampler(unit, state.units[unit].sampler));
      }
      safely(() => gl.activeTexture(state.active));
      safely(() => gl.useProgram(state.program)); safely(() => gl.bindVertexArray(state.vao));
      for (const [cap, enabled] of state.caps) safely(() => enabled ? gl.enable(cap) : gl.disable(cap));
      safely(() => gl.colorMask(...state.mask));
      safely(() => gl.bindFramebuffer(gl.FRAMEBUFFER, null));
      safely(() => gl.viewport(0, 0, width, height));
    }
    function pass(stage, target, scene, bloom, dx = 0, dy = 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
      gl.viewport(0, 0, target ? target.width : width, target ? target.height : height);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.texture);
      gl.activeTexture(gl.TEXTURE0 + 1); gl.bindTexture(gl.TEXTURE_2D, bloom.texture);
      gl.uniform1i(uniforms.uStage, stage); gl.uniform2f(uniforms.uDirection, dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function present(options = {}) {
      if (disposed || !ready) return false;
      if (gl.isContextLost()) { dispose(); return false; }
      let state;
      try { state = capture(); }
      catch (error) {
        safely(() => gl.bindFramebuffer(gl.FRAMEBUFFER, null));
        safely(() => gl.viewport(0, 0, width, height));
        dispose(); throw error;
      }
      let failure = null;
      try {
        if ((options.width !== undefined && options.width !== width) || (options.height !== undefined && options.height !== height)) throw new Error('Post present dimensions must match begin dimensions');
        gl.useProgram(program); gl.bindVertexArray(vao);
        for (const [cap] of state.caps) gl.disable(cap);
        gl.colorMask(true, true, true, true); gl.bindSampler(0, null); gl.bindSampler(1, null);
        gl.uniform1i(uniforms.uScene, 0); gl.uniform1i(uniforms.uBloom, 1);
        gl.uniform2f(uniforms.uRes, width, height);
        gl.uniform1f(uniforms.uDiffusion, amount(options.diffusion)); gl.uniform1f(uniforms.uDispersion, amount(options.dispersion)); gl.uniform1f(uniforms.uMoon, amount(options.moon));
        gl.uniform1f(uniforms.uTime, !options.reduced && Number.isFinite(options.time) ? options.time : 0);
        const [scene, a, b] = targets;
        // Both sampler units always point away from the current render target,
        // including uniforms belonging to branches not executed in that pass.
        pass(0, a, scene, scene);
        pass(1, b, a, scene, 1 / a.width, 0);
        pass(1, a, b, scene, 0, 1 / a.height);
        pass(2, null, scene, a);
      } catch (error) { failure = error; }
      finally { ready = false; restore(state); }
      if (failure) { dispose(); throw failure; }
      return true;
    }
    return {begin, present, dispose};
  };
})(window);
