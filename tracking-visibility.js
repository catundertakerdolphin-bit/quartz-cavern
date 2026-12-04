/* Asynchronous configurable particle visibility probe for the current cavern GL program.
 * The caller owns the render loop, program, VAO and scene uniforms. Times are
 * monotonic UI seconds. A completed sample expires 0.8 seconds after submission.
 */
(function (global) {
  'use strict';
  global.createCavernVisibility = function createCavernVisibility(gl, probeLocation, options = {}) {
    if (!gl || typeof gl.fenceSync !== 'function' || probeLocation == null) {
      throw new Error('Cavern visibility requires WebGL 2 and the uProbe uniform');
    }
    const count = typeof options === 'number' ? options : options.count ?? 12;
    if (!Number.isInteger(count) || count < 1 || count > 64) throw new Error('Visibility count must be 1..64');
    const COUNT = count, BYTES = COUNT * 4, INTERVAL = .12, MAX_AGE = .8;
    let texture = null, framebuffer = null, buffer = null;
    let pending = null, completed = null, lastSubmit = -Infinity;
    let disposed = false, failed = false;

    const safely = fn => { try { fn(); } catch (_) { /* Cleanup also runs after context loss. */ } };
    function clearPending() {
      const old = pending;
      pending = null;
      if (old) safely(() => gl.deleteSync(old.sync));
    }
    function release() {
      clearPending();
      const oldBuffer = buffer, oldFramebuffer = framebuffer, oldTexture = texture;
      buffer = framebuffer = texture = null;
      if (oldBuffer) safely(() => gl.deleteBuffer(oldBuffer));
      if (oldFramebuffer) safely(() => gl.deleteFramebuffer(oldFramebuffer));
      if (oldTexture) safely(() => gl.deleteTexture(oldTexture));
    }
    function disable() {
      failed = true;
      completed = null;
      lastSubmit = -Infinity;
      release();
    }
    function usable() {
      if (disposed || failed) return false;
      try {
        if (!gl.isContextLost()) return true;
      } catch (_) { /* An unusable context must not break the scene loop. */ }
      disable();
      return false;
    }

    if (gl.isContextLost()) throw new Error('Cannot create visibility probe on a lost WebGL context');
    const originalFramebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    const originalTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const originalBuffer = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING);
    try {
      texture = gl.createTexture();
      framebuffer = gl.createFramebuffer();
      buffer = gl.createBuffer();
      if (!texture || !framebuffer || !buffer) throw new Error('Could not allocate visibility probe resources');
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, COUNT, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('Visibility probe framebuffer is incomplete');
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, BYTES, gl.STREAM_READ);
    } catch (error) {
      release();
      throw error;
    } finally {
      safely(() => gl.bindFramebuffer(gl.FRAMEBUFFER, originalFramebuffer));
      safely(() => gl.bindTexture(gl.TEXTURE_2D, originalTexture));
      safely(() => gl.bindBuffer(gl.PIXEL_PACK_BUFFER, originalBuffer));
    }

    function fresh(now) {
      if (completed && (now < completed.sampledAt || now - completed.sampledAt > MAX_AGE)) completed = null;
      return completed;
    }
    function reset() {
      clearPending();
      completed = null;
      lastSubmit = -Infinity;
      if (!disposed && !failed) usable();
    }
    function submit(sample) {
      if (!usable() || !sample || pending) return false;
      const {now, sceneTime, width, height} = sample;
      if (![now, sceneTime, width, height].every(Number.isFinite) || width < 1 || height < 1 || now - lastSubmit < INTERVAL) return false;
      let camera;
      try { camera = Array.from(sample.camera); } catch (_) { return false; }
      if (!camera.length || !camera.every(Number.isFinite)) return false;
      let ids = null;
      if (sample.ids != null) {
        try { ids = Array.from(sample.ids); } catch (_) { return false; }
        if (ids.length > COUNT || ids.some(id => !Number.isSafeInteger(id) || id < 0) || new Set(ids).size !== ids.length) return false;
      }
      let positions = null;
      if (sample.positions != null) {
        try { positions = Array.from(sample.positions, position => Array.from(position)); } catch (_) { return false; }
        if (positions.length > COUNT || (ids && positions.length !== ids.length) || positions.some(position => position.length !== 3 || !position.every(Number.isFinite))) return false;
      }
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.uniform1i(probeLocation, 1);
        gl.viewport(0, 0, COUNT, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.readPixels(0, 0, COUNT, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) throw new Error('Could not create visibility probe fence');
        pending = {sync, camera, sceneTime, sampledAt: now, ids, positions, revision: sample.revision};
        gl.flush();
        lastSubmit = now;
        return true;
      } catch (_) {
        disable();
        return false;
      } finally {
        safely(() => gl.uniform1i(probeLocation, 0));
        safely(() => gl.bindFramebuffer(gl.FRAMEBUFFER, null));
        safely(() => gl.viewport(0, 0, width, height));
        safely(() => gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null));
      }
    }
    function poll(now) {
      if (!usable() || !Number.isFinite(now)) return null;
      try {
        if (pending) {
          const status = gl.clientWaitSync(pending.sync, 0, 0);
          if (status === gl.WAIT_FAILED) {
            reset();
            return null;
          }
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
            const pixels = new Uint8Array(BYTES), sample = pending;
            try {
              gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
              gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixels);
            } finally {
              safely(() => gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null));
            }
            clearPending();
            completed = {pixels, camera: sample.camera, sceneTime: sample.sceneTime, sampledAt: sample.sampledAt};
            if (sample.ids) completed.ids = sample.ids;
            if (sample.positions) completed.positions = sample.positions;
            if (sample.revision != null) completed.revision = sample.revision;
          }
        }
        return fresh(now);
      } catch (_) {
        disable();
        return null;
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      completed = null;
      release();
    }
    return {submit, poll, reset, dispose};
  };
})(window);
