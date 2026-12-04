/* Quartz Cavern — gesture-only event sounds, synthesized locally.
 * Call unlock() directly in the pointer gesture; await true before an event.
 * No notes are queued before unlock. Visibility/BFCache never resume by themselves.
 * Event methods return whether a sound was accepted; dispose returns a Promise.
 */
(function (global) {
  'use strict';

  global.createCavernInteractionAudio = function createCavernInteractionAudio() {
    const doc = global.document;
    const later = global.setTimeout.bind(global), cancel = global.clearTimeout.bind(global);
    const scale = [0, 2, 4, 7, 9], voices = new Set();
    const LIMIT = 12;
    let context = null, graph = null, glass = null, held = null;
    let volume = .25, muted = false, disposed = false, unlocked = false, cached = false;
    let pending = null, suspending = null, closing = null, hideTimer = null;
    let epoch = 0, sequence = 0;

    const hidden = () => !!(doc && doc.hidden);
    const inactive = () => hidden() || cached;
    const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
    const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;
    const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
    const note = step => 62 + scale[step % 5] + 12 * Math.floor(step / 5);
    const disconnect = node => { try { node.disconnect(); } catch (_) { /* Already detached. */ } };
    const ready = () => !disposed && !muted && !inactive() && unlocked && context && context.state === 'running' && volume > 0;

    function key(value) {
      const text = String(value ?? 0);
      let hash = 2166136261;
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
      return hash >>> 0;
    }

    function ramp(param, target, seconds) {
      const now = context.currentTime;
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
      else { const value = param.value; param.cancelScheduledValues(now); param.setValueAtTime(value, now); }
      param.linearRampToValueAtTime(target, now + seconds);
    }

    function clean(voice) {
      if (voice.cleaned) return;
      voice.cleaned = true; voice.oscillator.onended = null;
      voice.nodes.forEach(disconnect); voices.delete(voice);
      if (held === voice) held = null;
    }

    function retire(voice, seconds) {
      if (!voice || voice.cleaned) return;
      const now = context.currentTime;
      if (context.state === 'running' && seconds > 0) {
        ramp(voice.envelope.gain, 0, seconds);
        try { voice.oscillator.stop(Math.min(voice.end, now + seconds + .015)); } catch (_) { clean(voice); }
      } else {
        voice.oscillator.onended = null;
        try { voice.oscillator.stop(now); } catch (_) { /* Context may already be closed. */ }
        clean(voice);
      }
      if (held === voice) held = null;
    }

    function releaseAll(seconds) { for (const voice of Array.from(voices)) retire(voice, seconds); }
    function clearHideTimer() { if (hideTimer !== null) { cancel(hideTimer); hideTimer = null; } }

    function onContextState() {
      if (context && context.state !== 'running') {
        unlocked = false;
        releaseAll(0);
      }
    }

    function ensureContext() {
      if (context) return;
      const Constructor = global.AudioContext || global.webkitAudioContext;
      if (!Constructor) {
        const error = new Error('Web Audio is not supported by this browser.');
        error.code = 'AUDIO_UNSUPPORTED'; throw error;
      }
      // This constructor stays synchronous inside unlock(), in the user gesture.
      const ctx = new Constructor({ latencyHint: 'interactive' }), nodes = [];
      try {
        const filter = ctx.createBiquadFilter(); nodes.push(filter);
        filter.type = 'lowpass'; filter.frequency.setValueAtTime(5600, ctx.currentTime); filter.Q.setValueAtTime(.55, ctx.currentTime);
        const compressor = ctx.createDynamicsCompressor(); nodes.push(compressor);
        for (const [name, value] of [['threshold', -18], ['knee', 12], ['ratio', 6], ['attack', .006], ['release', .18]]) {
          compressor[name].setValueAtTime(value, ctx.currentTime);
        }
        const shaper = ctx.createWaveShaper(); nodes.push(shaper);
        const curve = new Float32Array(257);
        for (let i = 0; i < curve.length; i++) curve[i] = .78 * Math.tanh((i / 128 - 1) / .78);
        shaper.curve = curve;
        const master = ctx.createGain(); nodes.push(master);
        master.gain.setValueAtTime(muted ? 0 : volume, ctx.currentTime);
        filter.connect(compressor); compressor.connect(shaper); shaper.connect(master); master.connect(ctx.destination);
        // Pure harmonic partials, without a noise transient or a recorded sample.
        glass = ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, .12, .035, .022]));
        context = ctx; graph = { input: filter, master, nodes };
        ctx.addEventListener('statechange', onContextState);
      } catch (error) {
        nodes.forEach(disconnect);
        Promise.resolve(ctx.close()).catch(() => {});
        throw error;
      }
    }

    function suspendNow() {
      if (!context || disposed || context.state !== 'running' || suspending) return suspending;
      let operation;
      try { operation = Promise.resolve(context.suspend()).catch(() => {}); }
      catch (_) { return null; }
      suspending = operation;
      operation.then(() => { if (suspending === operation) suspending = null; });
      return operation;
    }

    function unlock(options = {}) {
      if (disposed || muted || inactive()) return Promise.resolve(false);
      if (pending) {
        // An early touch pointerdown may leave resume pending without activation.
        // A new trusted release must retry it synchronously, not just await it.
        if (options?.retry && context && context.state !== 'running') {
          try { Promise.resolve(context.resume()).catch(() => {}); } catch (_) { /* The original unlock still owns its result. */ }
        }
        return pending;
      }
      clearHideTimer();
      const request = epoch;
      let immediate;
      try { ensureContext(); immediate = Promise.resolve(context.resume()); }
      catch (error) { return Promise.reject(error); }
      const ctx = context;
      const valid = () => !disposed && !muted && !inactive() && request === epoch && ctx === context && ctx.state !== 'closed';
      // Calling resume above preserves gesture authorization. Waiting out an
      // earlier hidden-tab suspend prevents its late completion winning a race.
      const operation = Promise.all([immediate, suspending]).then(async () => {
        if (!valid()) { if (inactive()) suspendNow(); return false; }
        if (ctx.state !== 'running') await ctx.resume();
        if (!valid() || ctx.state !== 'running') { if (inactive()) suspendNow(); return false; }
        unlocked = true; ramp(graph.master.gain, volume, .025); return true;
      });
      pending = operation;
      operation.then(() => { if (pending === operation) pending = null; }, () => {
        if (pending === operation) { pending = null; unlocked = false; }
      });
      return operation;
    }

    function voice(midi, amplitude, offset, duration, pan, sustained = false, soft = false, attack = .014) {
      const at = context.currentTime + offset;
      const oscillator = context.createOscillator(), envelope = context.createGain();
      const panner = context.createStereoPanner ? context.createStereoPanner() : context.createGain();
      if (panner.pan) panner.pan.setValueAtTime(pan, at);
      if (soft) oscillator.type = 'sine'; else oscillator.setPeriodicWave(glass);
      oscillator.frequency.setValueAtTime(hz(midi), at);
      // A few cents settle into the scale note; no semitone swoop or noise bang.
      oscillator.detune.setValueAtTime(soft ? 0 : 13, at);
      oscillator.detune.linearRampToValueAtTime(0, at + .085);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(amplitude, at + (soft ? .10 : attack));
      if (!sustained) {
        envelope.gain.exponentialRampToValueAtTime(.0001, at + duration - .025);
        envelope.gain.linearRampToValueAtTime(0, at + duration);
      }
      oscillator.connect(envelope); envelope.connect(panner); panner.connect(graph.input);
      const item = { oscillator, envelope, nodes: [oscillator, envelope, panner], end: sustained ? Infinity : at + duration + .015, cleaned: false };
      voices.add(item); oscillator.onended = () => clean(item);
      oscillator.start(at); if (!sustained) oscillator.stop(item.end);
      return item;
    }

    function split(data = {}) {
      if (!ready() || voices.size + 2 > LIMIT) return false;
      data = data || {};
      const generation = Math.floor(clamp(finite(data.generation), 0, 5));
      const seed = clamp(finite(data.seed), 0, 1);
      const index = (key(data.id) + Math.floor(seed * 4) + sequence * 2) % 5;
      const step = Math.min(13, index + Math.min(generation, 2) * 5);
      const strength = .20 * Math.pow(.69, generation), pan = (seed - .5) * .32;
      voice(note(step + 1), strength, 0, .36, pan);
      voice(note(step), strength * .73, .065, .48, -pan);
      sequence = (sequence + 1) % 5;
      return true;
    }

    function crystal(id) {
      if (!ready() || voices.size >= LIMIT) return false;
      const index = (key(id) + sequence * 2) % 5;
      voice(74 + scale[index], .24, 0, 1.35, (index - 2) * .06);
      sequence = (sequence + 1) % 5;
      return true;
    }

    function harmonic(kind, data) {
      if (!ready()) return false;
      data = data && typeof data === 'object' ? data : { id: data };
      const seed = clamp(finite(data.seed, .5), 0, 1);
      const variation = (key(data.id) + Math.floor(seed * 2) + sequence) % 3;
      // [pentatonic degree, level, delay, duration, attack]. The burst opens
      // upward like a glass flourish, with no noise, sub-bass or impact transient.
      const patterns = {
        merge: [[2, .10, 0, .95, .075], [4, .075, .09, 1.10, .08], [6, .06, .18, 1.25, .095]],
        burst: [[4, .07, 0, .80, .06], [6, .065, .055, 1.05, .075], [9, .055, .13, 1.30, .09], [11, .045, .22, 1.55, .12]],
        rebirth: [[5, .085, 0, 1.10, .09], [8, .065, .16, 1.40, .12], [10, .05, .32, 1.60, .16]],
      };
      const pattern = patterns[kind];
      // Reserve a complete motif, never emit half a chord at the voice limit.
      if (voices.size + pattern.length > LIMIT) return false;
      for (let i = 0; i < pattern.length; i++) {
        const [step, level, delay, duration, attack] = pattern[i];
        const pan = (i / (pattern.length - 1) - .5) * .30 + (seed - .5) * .08;
        voice(note(step + variation), level, delay, duration, pan, false, false, attack);
      }
      sequence = (sequence + 1) % 5;
      return true;
    }

    const merge = data => harmonic('merge', data);
    const burst = data => harmonic('burst', data);
    const rebirth = data => harmonic('rebirth', data);

    function hold(tension) {
      if (!ready() || !Number.isFinite(tension)) return false;
      tension = clamp(tension, 0, 1);
      const midi = 50 + scale[Math.min(4, Math.floor(tension * 5))];
      const level = .014 + .018 * tension;
      if (!held) {
        if (voices.size >= LIMIT) return false;
        held = voice(midi, level, 0, 0, 0, true, true);
      } else {
        ramp(held.oscillator.frequency, hz(midi), .10);
        ramp(held.envelope.gain, level, .10);
      }
      return true;
    }

    function release() { if (held) retire(held, .16); }

    function setVolume(value) {
      if (disposed || !Number.isFinite(value)) return;
      volume = clamp(value, 0, 1);
      if (graph) ramp(graph.master.gain, muted || inactive() ? 0 : volume, .04);
    }

    function setMuted(value) {
      if (disposed) return;
      muted = !!value;
      if (muted) { epoch++; pending = null; releaseAll(.04); }
      if (graph) ramp(graph.master.gain, muted || inactive() ? 0 : volume, .04);
    }

    function onVisibility() {
      clearHideTimer();
      if (!hidden() || disposed) return;
      epoch++; unlocked = false; pending = null;
      releaseAll(.04);
      if (graph) ramp(graph.master.gain, 0, .04);
      if (context) hideTimer = later(() => { hideTimer = null; if (hidden()) suspendNow(); }, 75);
    }

    function onPageHide(event) {
      if (!event || !event.persisted) return dispose();
      if (disposed) return;
      cached = true; unlocked = false; epoch++; pending = null;
      clearHideTimer(); releaseAll(.04);
      if (graph) ramp(graph.master.gain, 0, .04);
      // The browser may freeze JS timers immediately after pagehide. Request
      // suspension now; retain the graph for a new gesture after pageshow.
      return suspendNow();
    }

    function onPageShow() {
      if (disposed) return;
      cached = false;
      // No resume here: returning from BFCache is not a fresh audio gesture.
    }

    function dispose() {
      if (closing) return closing;
      disposed = true; unlocked = false; epoch++;
      clearHideTimer();
      if (doc) doc.removeEventListener('visibilitychange', onVisibility);
      if (global.removeEventListener) {
        global.removeEventListener('pagehide', onPageHide);
        global.removeEventListener('pageshow', onPageShow);
      }
      if (!context) { closing = Promise.resolve(); return closing; }
      const ctx = context, fade = ctx.state === 'running' ? .045 : 0;
      releaseAll(fade);
      if (graph) ramp(graph.master.gain, 0, fade);
      closing = new Promise(resolve => {
        const finish = () => {
          releaseAll(0); ctx.removeEventListener('statechange', onContextState);
          graph.nodes.forEach(disconnect);
          try { Promise.resolve(ctx.close()).catch(() => {}).then(resolve); } catch (_) { resolve(); }
        };
        if (fade) later(finish, 70); else finish();
      });
      return closing;
    }

    if (doc) doc.addEventListener('visibilitychange', onVisibility);
    if (global.addEventListener) {
      global.addEventListener('pagehide', onPageHide);
      global.addEventListener('pageshow', onPageShow);
    }
    return { unlock, split, crystal, merge, burst, rebirth, hold, release, setVolume, setMuted, dispose };
  };
})(window);
