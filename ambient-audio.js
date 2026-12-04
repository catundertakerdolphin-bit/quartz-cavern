/* Quartz Cavern — generated locally with Web Audio, no recordings or downloads.
 * Call createCavernAudio().start() directly from a user gesture and await it.
 * start() resolves true when playing, false if cancelled/deferred by visibility.
 * stop() fades out; dispose() releases the graph and returns the close promise.
 */
(function (global) {
  'use strict';

  global.createCavernAudio = function createCavernAudio() {
    const doc = global.document;
    const later = global.setTimeout.bind(global);
    const cancel = global.clearTimeout.bind(global);
    const retired = new Set();
    const chords = [[38, 50, 57, 64], [38, 54, 59, 64], [38, 50, 59, 66], [38, 52, 57, 62]];
    const glassNotes = [62, 66, 69, 71, 74, 76]; // D/F#/A/B/E, without semitone friction.
    let context = null, graph = null, impulse = null, current = null;
    let volume = .25, enabled = false, disposed = false, epoch = 0;
    let pending = null, suspending = null, idleTimer = null;

    const hidden = () => !!(doc && doc.hidden);
    const random = (lo, hi) => lo + Math.random() * (hi - lo);
    const frequency = midi => 440 * Math.pow(2, (midi - 69) / 12);
    const disconnect = node => { try { node.disconnect(); } catch (_) { /* Already released. */ } };

    function hold(param, time) {
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(time);
      else {
        const value = param.value;
        param.cancelScheduledValues(time);
        param.setValueAtTime(value, time);
      }
    }

    function ramp(param, value, seconds) {
      const now = context.currentTime;
      hold(param, now);
      param.linearRampToValueAtTime(value, now + seconds);
    }

    function clearIdleTimer() {
      if (idleTimer !== null) { cancel(idleTimer); idleTimer = null; }
    }

    function makeImpulse(ctx) {
      // A short, dark stereo cave tail. Generated once per AudioContext and
      // shared by all restarts; low-pass-shaped noise is an impulse, not a hiss.
      const seconds = 5.4, count = Math.ceil(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(2, count, ctx.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        let previous = 0;
        for (let i = 0; i < count; i++) {
          previous = .72 * previous + .28 * (Math.random() * 2 - 1);
          const t = i / ctx.sampleRate;
          data[i] = previous * Math.pow(1 - i / count, 2.8) * Math.min(1, t / .035);
        }
        if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(data, channel);
      }
      return buffer;
    }

    function ensureContext() {
      if (context && context.state !== 'closed') return;
      const AudioContextClass = global.AudioContext || global.webkitAudioContext;
      if (!AudioContextClass) {
        const error = new Error('Web Audio is not supported by this browser.');
        error.code = 'AUDIO_UNSUPPORTED'; throw error;
      }
      // This function is reached only by start(), never on page load.
      const ctx = new AudioContextClass({ latencyHint: 'playback' });
      const nodes = [];
      try {
        const compressor = ctx.createDynamicsCompressor(); nodes.push(compressor);
        compressor.threshold.setValueAtTime(-22, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(2, ctx.currentTime);
        compressor.attack.setValueAtTime(.03, ctx.currentTime);
        compressor.release.setValueAtTime(.9, ctx.currentTime);
        const master = ctx.createGain(); nodes.push(master);
        master.gain.setValueAtTime(volume * 2.55, ctx.currentTime);
        compressor.connect(master); master.connect(ctx.destination);
        impulse = makeImpulse(ctx);
        context = ctx; graph = { compressor, master, nodes };
        ctx.addEventListener('statechange', onContextState);
      } catch (error) {
        nodes.forEach(disconnect);
        Promise.resolve(ctx.close()).catch(() => {});
        throw error;
      }
    }

    function cleanVoice(run, voice) {
      if (voice.cleaned) return;
      voice.cleaned = true;
      for (const oscillator of voice.sources) {
        oscillator.onended = null;
        try { oscillator.stop(); } catch (_) { /* An ended source is harmless. */ }
      }
      voice.nodes.forEach(disconnect);
      run.voices.delete(voice);
    }

    function cleanRun(run) {
      if (!run || run.cleaned) return;
      run.cleaned = true;
      if (run.timer !== null) cancel(run.timer);
      if (run.cleanupTimer !== null) cancel(run.cleanupTimer);
      run.timer = run.cleanupTimer = null;
      for (const voice of Array.from(run.voices)) cleanVoice(run, voice);
      run.nodes.forEach(disconnect);
      retired.delete(run);
    }

    function retire(run, fadeSeconds) {
      if (!run || run.cleaned || run.retiring) return;
      run.retiring = true;
      if (run.timer !== null) { cancel(run.timer); run.timer = null; }
      if (!context || context.state !== 'running' || fadeSeconds === 0) { cleanRun(run); return; }
      // Each run has its own post-reverb fader. A rapid restart cannot unmute
      // a stopped run's oscillators or its reverberant tail.
      ramp(run.output.gain, 0, fadeSeconds);
      const stopAt = context.currentTime + fadeSeconds + .04;
      for (const voice of run.voices) for (const oscillator of voice.sources) {
        try { oscillator.stop(Math.min(stopAt, voice.end)); } catch (_) { /* Already ended. */ }
      }
      retired.add(run);
      run.cleanupTimer = later(() => cleanRun(run), (fadeSeconds + .12) * 1000);
    }

    function quietContext() {
      if (!context || context.state !== 'running' || (enabled && !hidden()) || disposed || suspending) return;
      const operation = Promise.resolve(context.suspend()).catch(() => {});
      suspending = operation;
      operation.finally(() => { if (suspending === operation) suspending = null; });
    }

    function scheduleIdle(seconds) {
      clearIdleTimer();
      if (!context) return;
      if (context.state !== 'running') { quietContext(); return; }
      idleTimer = later(() => { idleTimer = null; quietContext(); }, seconds * 1000);
    }

    function voice(run, midi, at, glass, index) {
      const ctx = context;
      const envelope = ctx.createGain();
      const colour = ctx.createGain();
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      const fundamental = ctx.createOscillator(), overtone = ctx.createOscillator();
      const attack = glass ? random(4, 6.5) : random(5.5, 8);
      const plateau = glass ? random(.8, 2) : random(5, 9);
      const release = glass ? random(11, 17) : random(12, 18);
      const end = at + attack + plateau + release;
      const amplitude = glass ? random(.022, .031) : (index === 0 ? .032 : .026);
      const hz = frequency(midi);
      fundamental.type = 'sine'; overtone.type = glass ? 'sine' : 'triangle';
      fundamental.frequency.setValueAtTime(hz, at);
      overtone.frequency.setValueAtTime(hz * (glass ? 2.001 : 1), at);
      fundamental.detune.setValueAtTime(random(-1.6, 1.6), at);
      overtone.detune.setValueAtTime(random(-2.1, 2.1), at);
      colour.gain.setValueAtTime(glass ? .11 : .14, at);
      envelope.gain.setValueAtTime(0, at);
      envelope.gain.linearRampToValueAtTime(amplitude, at + attack);
      envelope.gain.setValueAtTime(amplitude, at + attack + plateau);
      envelope.gain.exponentialRampToValueAtTime(.00001, end - .7);
      envelope.gain.linearRampToValueAtTime(0, end);
      if (pan.pan) {
        pan.pan.setValueAtTime(random(-.35, .35), at);
        pan.pan.linearRampToValueAtTime(random(-.35, .35), end);
      }
      fundamental.connect(envelope); overtone.connect(colour); colour.connect(envelope);
      envelope.connect(pan); pan.connect(run.filter);
      const item = { nodes: [fundamental, overtone, colour, envelope, pan],
        sources: [fundamental, overtone], end: end + .05, cleaned: false, ended: 0 };
      run.voices.add(item);
      const onended = () => { if (++item.ended === 2) cleanVoice(run, item); };
      for (const oscillator of item.sources) {
        oscillator.onended = onended;
        oscillator.start(at); oscillator.stop(item.end);
      }
    }

    function tick(run) {
      run.timer = null;
      if (run !== current || run.cleaned || run.retiring || disposed || !enabled || hidden() || context.state !== 'running') return;
      const now = context.currentTime;
      // Resume a stalled foreground tab gently; never play a backlog of notes.
      if (run.nextPad < now - 1) run.nextPad = now + .08;
      if (run.nextGlass < now - 1) run.nextGlass = now + random(2, 5);
      const horizon = now + 1.2;
      if (run.nextPad <= horizon) {
        const at = Math.max(now + .05, run.nextPad);
        chords[run.harmony].forEach((midi, index) => voice(run, midi, at + index * .37, false, index));
        run.nextPad = at + random(18, 25);
        if (Math.random() < .7) run.harmony = (run.harmony + 1) % chords.length;
      }
      if (run.nextGlass <= horizon) {
        const at = Math.max(now + .05, run.nextGlass);
        voice(run, glassNotes[Math.floor(Math.random() * glassNotes.length)], at, true, 0);
        run.nextGlass = at + random(7, 14);
      }
      run.timer = later(() => tick(run), 400);
    }

    function makeRun() {
      const ctx = context, now = ctx.currentTime;
      const filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1350, now); filter.Q.setValueAtTime(.45, now);
      const dry = ctx.createGain(); dry.gain.setValueAtTime(.72, now);
      const wet = ctx.createGain(); wet.gain.setValueAtTime(.34, now);
      const reverb = ctx.createConvolver(); reverb.normalize = true; reverb.buffer = impulse;
      const output = ctx.createGain(); output.gain.setValueAtTime(0, now);
      output.gain.linearRampToValueAtTime(1, now + 4.5);
      filter.connect(dry); filter.connect(reverb); reverb.connect(wet);
      dry.connect(output); wet.connect(output); output.connect(graph.compressor);
      return { filter, output, nodes: [filter, dry, wet, reverb, output], voices: new Set(),
        timer: null, cleanupTimer: null, retiring: false, cleaned: false, harmony: 0,
        nextPad: now + .05, nextGlass: now + random(7, 12) };
    }

    function activate() {
      if (disposed || !enabled) return Promise.resolve(false);
      if (current && context.state === 'running' && !hidden()) return Promise.resolve(true);
      if (pending && pending.token === epoch) return pending.promise;
      clearIdleTimer();
      const token = ++epoch;
      const record = { token, promise: null }; pending = record;
      let resumed;
      try {
        ensureContext();
        // resume() is invoked synchronously in the click's task, before awaiting.
        const ctx = context, inFlightSuspend = suspending;
        resumed = ctx.state === 'running' && !inFlightSuspend ? Promise.resolve() : ctx.resume();
        if (inFlightSuspend) {
          // suspend() changes state asynchronously. A new click must outlive
          // that queued operation, even if state still reads "running" now.
          resumed = Promise.all([resumed, inFlightSuspend]).then(() => {
            if (!disposed && enabled && !hidden() && token === epoch && ctx.state !== 'closed') return ctx.resume();
          });
        }
      } catch (error) {
        pending = null; enabled = false; return Promise.reject(error);
      }
      record.promise = Promise.resolve(resumed).then(() => {
        if (disposed || !enabled || hidden() || token !== epoch) { quietContext(); return false; }
        if (context.state !== 'running') throw new Error('Audio could not resume. Try the sound button again.');
        current = makeRun(); tick(current); return true;
      }).catch(error => {
        if (disposed || token !== epoch || !enabled) return false;
        enabled = false; retire(current, 0); current = null; quietContext();
        throw error;
      }).finally(() => { if (pending === record) pending = null; });
      return record.promise;
    }

    function start() {
      if (disposed) return Promise.reject(new Error('This cavern audio engine has been disposed.'));
      enabled = true;
      return activate();
    }

    function stop() {
      if (disposed) return;
      enabled = false; ++epoch; pending = null;
      const run = current; current = null; retire(run, 2.6);
      scheduleIdle(2.8);
    }

    function onVisibility() {
      if (disposed) return;
      if (hidden()) {
        ++epoch; pending = null;
        const run = current; current = null; retire(run, .55); scheduleIdle(.75);
      } else if (enabled && context) activate().catch(() => {});
    }

    function onContextState() {
      if (disposed || !context) return;
      if (context.state !== 'running') {
        clearIdleTimer();
        if (current) { const run = current; current = null; retire(run, 0); }
        for (const run of Array.from(retired)) cleanRun(run);
      } else if (enabled && !hidden() && !current && !pending) activate().catch(() => {});
    }

    function setVolume(value) {
      value = Number(value);
      if (!Number.isFinite(value) || disposed) return;
      volume = Math.min(1, Math.max(0, value));
      if (context && context.state !== 'closed') ramp(graph.master.gain, volume * 2.55, .35);
    }

    function dispose() {
      if (disposed) return Promise.resolve();
      disposed = true; enabled = false; ++epoch; pending = null; clearIdleTimer();
      doc?.removeEventListener('visibilitychange', onVisibility);
      if (context) context.removeEventListener('statechange', onContextState);
      cleanRun(current); current = null;
      for (const run of Array.from(retired)) cleanRun(run);
      graph?.nodes.forEach(disconnect); impulse = null; graph = null;
      const ctx = context; context = null;
      return ctx && ctx.state !== 'closed' ? Promise.resolve(ctx.close()).catch(() => {}) : Promise.resolve();
    }

    doc?.addEventListener('visibilitychange', onVisibility);
    return { start, stop, setVolume, dispose,
      get enabled() { return enabled && !disposed; },
      get playing() { return !!current && context?.state === 'running' && !hidden(); } };
  };
})(window);
