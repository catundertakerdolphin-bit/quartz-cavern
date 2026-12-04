'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const sourcePath = path.join(__dirname, 'interaction-audio.js');

function harness({ unsupported = false, deferredResume = false, deferredSuspend = false, failResume = false, activationRequired = false } = {}) {
  const contexts = [], timers = new Map(), documentEvents = new Map(), windowEvents = new Map();
  let now = 0, timerId = 0, activation = false;
  class Param {
    constructor(value = 0) { this.value = value; this.events = []; }
    setValueAtTime(v, t) { assert(Number.isFinite(v)); this.value = v; this.events.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { assert(Number.isFinite(v)); this.value = v; this.events.push(['linear', v, t]); }
    exponentialRampToValueAtTime(v, t) { assert(v > 0); this.value = v; this.events.push(['exponential', v, t]); }
    setTargetAtTime(v, t, k) { assert(Number.isFinite(v)); this.value = v; this.events.push(['target', v, t, k]); }
    cancelAndHoldAtTime(t) { this.events.push(['hold', this.value, t]); }
    cancelScheduledValues(t) { this.events.push(['cancel', this.value, t]); }
  }
  class Node {
    constructor(context, kind) { this.kind = kind; this.connections = []; this.disconnected = false; context.nodes.push(this); }
    connect(n) { this.connections.push(n); return n; }
    disconnect() { this.connections = []; this.disconnected = true; }
  }
  class Context {
    constructor() {
      this.state = 'suspended'; this.currentTime = 0; this.nodes = []; this.oscillators = [];
      this.events = new Map(); this.resumes = this.suspends = this.closes = 0;
      this.pendingResumes = []; this.pendingSuspends = []; this.blockedResumes = []; this.resumeActivations = [];
      this.destination = new Node(this, 'destination'); contexts.push(this);
    }
    addEventListener(name, fn) { this.events.set(name, fn); }
    removeEventListener(name) { this.events.delete(name); }
    setState(value) { this.state = value; this.events.get('statechange')?.(); }
    resume() {
      this.resumes++;
      this.resumeActivations.push(activation);
      if (failResume) return Promise.reject(new Error('resume denied'));
      if (activationRequired && !activation && this.state !== 'running') return new Promise(resolve => this.blockedResumes.push(resolve));
      if (deferredResume) return new Promise(resolve => this.pendingResumes.push(() => { if (this.state !== 'closed') this.setState('running'); this.blockedResumes.splice(0).forEach(done => done()); resolve(); }));
      this.setState('running'); this.blockedResumes.splice(0).forEach(resolve => resolve()); return Promise.resolve();
    }
    resolveResumes() { this.pendingResumes.splice(0).forEach(fn => fn()); }
    suspend() {
      this.suspends++;
      if (deferredSuspend) return new Promise(resolve => this.pendingSuspends.push(() => { if (this.state !== 'closed') this.setState('suspended'); resolve(); }));
      if (this.state !== 'closed') this.setState('suspended'); return Promise.resolve();
    }
    resolveSuspends() { this.pendingSuspends.splice(0).forEach(fn => fn()); }
    close() { this.closes++; this.setState('closed'); return Promise.resolve(); }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
    createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Param(); n.Q = new Param(); return n; }
    createWaveShaper() { return new Node(this, 'shaper'); }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Param(); return n; }
    createPeriodicWave(real, imaginary) { return { real, imaginary }; }
    createDynamicsCompressor() {
      const n = new Node(this, 'compressor');
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Param();
      return n;
    }
    createOscillator() {
      const n = new Node(this, 'oscillator'); n.frequency = new Param(440); n.detune = new Param();
      n.startTime = null; n.stopTime = Infinity; n.ended = false;
      n.setPeriodicWave = wave => { n.wave = wave; };
      n.start = t => { assert.equal(n.startTime, null); n.startTime = t ?? this.currentTime; };
      n.stop = t => { n.stopTime = t ?? this.currentTime; this.endDue(); };
      this.oscillators.push(n); return n;
    }
    endDue() { for (const n of this.oscillators) if (!n.ended && n.stopTime <= this.currentTime) { n.ended = true; n.onended?.(); } }
  }
  const document = { hidden: false, addEventListener: (k, f) => documentEvents.set(k, f), removeEventListener: k => documentEvents.delete(k) };
  const window = {
    document, AudioContext: unsupported ? undefined : Context,
    addEventListener: (k, f) => windowEvents.set(k, f), removeEventListener: k => windowEvents.delete(k),
    setTimeout: (fn, ms) => { const id = ++timerId; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: id => timers.delete(id),
  };
  assert(fs.existsSync(sourcePath), 'interaction-audio.js must implement the event sound module');
  vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), { window, console, Float32Array, Math, Set, Promise }, { filename: sourcePath });
  const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  function move(next) { const dt = (next - now) / 1000; now = next; for (const c of contexts) if (c.state === 'running') { c.currentTime += dt; c.endDue(); } }
  async function advance(ms) {
    const end = now + ms;
    for (let i = 0; i < 1000; i++) {
      const next = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      move(next[1].at); timers.delete(next[0]); next[1].fn(); await flush();
    }
    move(end); await flush();
  }
  return { window, contexts, timers, documentEvents, windowEvents, advance, flush,
    wallTime: () => now,
    activate(fn) { activation = true; try { return fn(); } finally { activation = false; } },
    create: () => window.createCavernInteractionAudio(),
    active: () => contexts.flatMap(c => c.oscillators).filter(n => !n.ended),
    hidden: async value => { document.hidden = value; documentEvents.get('visibilitychange')?.(); await flush(); },
    pagehide: (persisted = false) => windowEvents.get('pagehide')?.({ persisted }),
    pageshow: (persisted = true) => windowEvents.get('pageshow')?.({ persisted }),
  };
}

async function finish(h, audio) { const p = audio.dispose(); await h.advance(200); await p; }
function master(c) { return c.nodes.find(n => n.kind === 'gain' && n.connections.includes(c.destination)); }
function pitch(hz) { return 69 + 12 * Math.log2(hz / 440); }
function amplitude(osc) { return Math.max(...osc.connections[0].gain.events.filter(e => ['set', 'linear', 'exponential', 'target'].includes(e[0])).map(e => e[1])); }

test('loading/factory/events/volume are silent and lazy until an explicit unlock', async () => {
  const h = harness(), a = h.create();
  a.split({ id: 1 }); a.crystal(1); a.hold(.7); a.release(); a.setVolume(.4); a.setMuted(false);
  assert.equal(h.contexts.length, 0); assert.equal(h.timers.size, 0);
  await h.advance(30000); assert.equal(h.contexts.length, 0);
  const pending = a.unlock(); assert.equal(h.contexts.length, 1, 'context construction must stay in the gesture stack');
  assert.equal(h.contexts[0].resumes, 1); assert.equal(await pending, true);
  assert.equal(h.active().length, 0, 'unlock must not make a sound'); await finish(h, a);
});

test('concurrent unlocks use one context and one pending resume', async () => {
  const h = harness({ deferredResume: true }), a = h.create();
  const first = a.unlock(), second = a.unlock(); const c = h.contexts[0];
  assert.equal(h.contexts.length, 1); assert.equal(c.resumes, 1); a.split({ id: 2 });
  assert.equal(c.oscillators.length, 0, 'events before unlock completes must not become stale queued sounds');
  c.resolveResumes(); assert.equal(await first, true); assert.equal(await second, true); await finish(h, a);
});

test('split is short, descends gently, and child notes are higher and quieter', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  assert.equal(a.split({ id: 'fly', generation: 0, seed: .3 }), true);
  const parent = c.oscillators.slice(); assert.equal(parent.length, 2);
  assert(parent[0].frequency.value > parent[1].frequency.value);
  assert(parent[1].startTime > parent[0].startTime);
  assert(parent.every(o => o.stopTime - o.startTime < 1 && amplitude(o) <= .25));
  assert(parent.every(o => o.connections[0].gain.events.some(e => e[0] === 'linear' && e[2] > o.startTime)));
  const parentPeak = Math.max(...parent.map(amplitude));
  await h.advance(1000); assert.equal(h.active().length, 0);
  a.split({ id: 'fly', generation: 1, seed: .3 }); const child = c.oscillators.slice(2);
  assert(Math.min(...child.map(o => o.frequency.value)) >= Math.max(...parent.map(o => o.frequency.value)));
  assert(Math.max(...child.map(amplitude)) < parentPeak); await finish(h, a);
});

test('all event fundamentals stay in bounded D-major pentatonic, and crystal is a clear higher bell', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  for (let i = 0; i < 35; i++) {
    a.split({ id: i, generation: i % 7, seed: i / 34 }); a.crystal(i); await h.advance(1600);
  }
  for (const osc of c.oscillators) {
    const midi = pitch(osc.frequency.value); assert(Math.abs(midi - Math.round(midi)) < 1e-8);
    assert(midi >= 62 && midi <= 95); assert([2, 4, 6, 9, 11].includes(Math.round(midi) % 12));
  }
  const before = c.oscillators.length; a.crystal('test');
  assert(c.oscillators.slice(before).every(o => pitch(o.frequency.value) >= 74)); await finish(h, a);
});

test('rapid clicks and repeated holds never exceed twelve live oscillators and finite notes clean themselves', async () => {
  const h = harness(), a = h.create(); await a.unlock();
  for (let i = 0; i < 300; i++) { a.split({ id: i, generation: i % 3 }); a.crystal(i); a.hold(i % 10 / 10); assert(h.active().length <= 12); }
  a.release(); await h.advance(2200); assert.equal(h.active().length, 0);
  assert.equal(h.timers.size, 0); assert(h.contexts[0].oscillators.every(o => o.disconnected)); await finish(h, a);
});

test('hold is one quiet voice updated in place, release fades and never restarts a background bed', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  a.hold(0); const first = c.oscillators[0], low = first.frequency.value;
  for (let i = 0; i <= 20; i++) a.hold(i / 20);
  assert.equal(c.oscillators.length, 1); assert(first.frequency.value > low); assert(amplitude(first) < .06);
  a.release(); assert(first.stopTime > c.currentTime); await h.advance(500);
  assert.equal(h.active().length, 0); await h.advance(20000); assert.equal(c.oscillators.length, 1); await finish(h, a);
});

test('volume/mute smooth ramps, rejects invalid values, and muted events do not allocate voices', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0], output = master(c);
  assert.equal(output.gain.value, .25); a.setVolume(9); assert.equal(output.gain.value, 1);
  a.setVolume(NaN); assert.equal(output.gain.value, 1); a.setVolume(-4); assert.equal(output.gain.value, 0);
  a.setVolume(.4); a.split({ id: 1 }); a.setMuted(true); assert.equal(output.gain.value, 0);
  const count = c.oscillators.length; a.split({ id: 2 }); a.crystal(2); a.hold(1); assert.equal(c.oscillators.length, count);
  await h.advance(200); assert.equal(h.active().length, 0); a.setMuted(false); assert.equal(output.gain.value, .4);
  assert(output.gain.events.some(e => e[0] === 'linear')); await finish(h, a);
});

test('output has compression and a bounded soft-clip curve before the final master', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  assert(c.nodes.some(n => n.kind === 'compressor'));
  const shaper = c.nodes.find(n => n.kind === 'shaper'); assert(shaper && shaper.curve.length >= 128);
  assert(Math.max(...shaper.curve.map(Math.abs)) < 1); assert.equal(shaper.curve[(shaper.curve.length - 1) / 2], 0);
  await finish(h, a);
});

test('hidden tabs fade and suspend, returning visible does not auto-resume or replay events', async () => {
  const h = harness(), a = h.create(); await a.unlock(); a.hold(.5); await h.hidden(true); await h.advance(200);
  const c = h.contexts[0]; assert.equal(c.state, 'suspended'); assert.equal(h.active().length, 0);
  const resumes = c.resumes; await h.hidden(false); await h.advance(2000); assert.equal(c.resumes, resumes);
  a.split({ id: 3 }); assert.equal(h.active().length, 0); await a.unlock(); a.crystal(3); assert(h.active().length > 0); await finish(h, a);
});

test('hidden during pending unlock cannot create ghost notes or leave a running hidden context', async () => {
  const h = harness({ deferredResume: true }), a = h.create(); const pending = a.unlock(), c = h.contexts[0];
  await h.hidden(true); c.resolveResumes(); assert.equal(await pending, false); await h.advance(200);
  assert.equal(c.state, 'suspended'); assert.equal(h.active().length, 0); await finish(h, a);
});

test('a new gesture recovers from a pending suspend race with one context', async () => {
  const h = harness({ deferredSuspend: true }), a = h.create(); await a.unlock(); await h.hidden(true); await h.advance(100);
  const c = h.contexts[0]; assert.equal(c.pendingSuspends.length, 1); await h.hidden(false); const pending = a.unlock();
  c.resolveSuspends(); assert.equal(await pending, true); assert.equal(c.state, 'running'); assert.equal(h.contexts.length, 1);
  a.crystal(1); assert(h.active().length > 0); await finish(h, a);
});

test('pagehide disposes once, removes listeners and refuses future unlock/events', async () => {
  const h = harness(), a = h.create(); await a.unlock(); a.split({ id: 1 }); h.pagehide(); await h.advance(200);
  const c = h.contexts[0]; assert.equal(c.closes, 1); assert.equal(h.active().length, 0);
  assert.equal(h.documentEvents.size, 0); assert.equal(h.windowEvents.size, 0); assert.equal(c.events.size, 0);
  assert.equal(await a.unlock(), false); a.crystal(1); await a.dispose(); assert.equal(c.closes, 1); assert.equal(h.timers.size, 0);
});

test('persisted pagehide suspends without disposal and every BFCache return requires a new gesture', async () => {
  const h = harness(), a = h.create(); await a.unlock(); a.setVolume(.42); const c = h.contexts[0];
  for (let visit = 0; visit < 3; visit++) {
    a.hold(.6); assert(h.active().length > 0); h.pagehide(true); await h.flush();
    assert.equal(c.closes, 0); assert.equal(c.state, 'suspended'); assert.equal(h.active().length, 0);
    assert(h.documentEvents.has('visibilitychange')); assert(h.windowEvents.has('pagehide'));
    const resumes = c.resumes;
    assert.equal(await a.unlock(), false, 'a cached page must not resume even if document.hidden has not updated');
    h.pageshow(); await h.flush(); assert.equal(c.resumes, resumes);
    a.crystal(visit); assert.equal(h.active().length, 0, 'pageshow alone must not restore unlock');
    assert.equal(await a.unlock(), true); assert.equal(h.contexts.length, 1);
    assert.equal(master(c).gain.value, .42); assert.equal(a.crystal(visit), true);
  }
  await finish(h, a); assert.equal(c.closes, 1); assert.equal(h.windowEvents.size, 0);
});

test('BFCache invalidates an unfinished unlock and accepts a fresh gesture after pageshow', async () => {
  const h = harness({ deferredResume: true }), a = h.create();
  const old = a.unlock(), c = h.contexts[0]; h.pagehide(true); h.pageshow();
  const fresh = a.unlock(); assert.equal(c.resumes, 2, 'the new gesture must not reuse the obsolete pending request');
  c.resolveResumes(); assert.equal(await old, false); assert.equal(await fresh, true);
  assert.equal(c.closes, 0); assert.equal(a.split({ id: 8 }), true); await finish(h, a);
});

test('BFCache before the first gesture remains lazy and preserves later unlock', async () => {
  const h = harness(), a = h.create(); h.pagehide(true); h.pageshow();
  assert.equal(h.contexts.length, 0); assert.equal(h.timers.size, 0);
  assert.equal(await a.unlock(), true); assert.equal(h.contexts.length, 1); await finish(h, a);
});

test('unsupported or rejected unlock reports failure without scheduling audio', async () => {
  const missing = harness({ unsupported: true }), a = missing.create(); await assert.rejects(a.unlock(), /supported/i); await finish(missing, a);
  const denied = harness({ failResume: true }), b = denied.create(); await assert.rejects(b.unlock(), /denied/); b.split({ id: 1 });
  assert.equal(denied.active().length, 0); await finish(denied, b);
});

test('merge/burst/rebirth stay lazy and muted like the other gesture sounds', async () => {
  const h = harness(), a = h.create();
  for (const kind of ['merge', 'burst', 'rebirth']) {
    assert.equal(typeof a[kind], 'function', `${kind} must be exposed`);
    assert.equal(a[kind]({ id: 'cloud', seed: .4 }), false);
  }
  assert.equal(h.contexts.length, 0); await a.unlock(); a.setMuted(true);
  for (const kind of ['merge', 'burst', 'rebirth']) assert.equal(a[kind]('cloud'), false);
  assert.equal(h.contexts[0].oscillators.length, 0); await finish(h, a);
});

test('merge/burst/rebirth have distinct soft pentatonic motifs, without an impact transient', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0], motifs = [];
  for (const [kind, count] of [['merge', 3], ['burst', 4], ['rebirth', 3]]) {
    assert.equal(typeof a[kind], 'function', `${kind} must be exposed`);
    const before = c.oscillators.length; assert.equal(a[kind]({ id: 4, seed: .37 }), true);
    const notes = c.oscillators.slice(before); assert.equal(notes.length, count);
    for (const osc of notes) {
      const midi = Math.round(pitch(osc.frequency.value));
      assert([2, 4, 6, 9, 11].includes(midi % 12)); assert(midi >= 62 && midi <= 95);
      assert(osc.wave && amplitude(osc) <= .12, 'quiet harmonic oscillators, without noise or a loud impulse');
      const attack = osc.connections[0].gain.events.find(e => e[0] === 'linear' && e[1] > 0);
      assert(attack[2] - osc.startTime >= .045); assert(osc.stopTime - osc.startTime <= 1.8);
    }
    if (kind === 'burst') assert(notes.every((osc, i) => i === 0 || osc.frequency.value > notes[i - 1].frequency.value));
    motifs.push(notes.map(osc => [Math.round(pitch(osc.frequency.value)), +(osc.startTime - notes[0].startTime).toFixed(3)]));
    await h.advance(2200); assert.equal(h.active().length, 0);
  }
  assert.notDeepEqual(motifs[0], motifs[2]); await finish(h, a);
});

test('burst survives release of the held tone and finishes its own envelope', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  a.hold(.95); const held = c.oscillators[0]; assert.equal(typeof a.burst, 'function');
  a.burst({ id: 'burst' }); const motif = c.oscillators.slice(1), ends = motif.map(n => n.stopTime);
  a.release(); assert(held.stopTime < Math.min(...ends)); assert.deepEqual(motif.map(n => n.stopTime), ends);
  await h.advance(250); assert(held.ended); assert(motif.some(n => !n.ended));
  await h.advance(2200); assert.equal(h.active().length, 0); await finish(h, a);
});

test('harmonic motifs reserve capacity atomically and rapid groups remain below twelve voices', async () => {
  const h = harness(), a = h.create(); await a.unlock(); const c = h.contexts[0];
  assert.equal(typeof a.burst, 'function'); assert.equal(typeof a.merge, 'function');
  for (let i = 0; i < 5; i++) a.split({ id: i });
  assert.equal(c.oscillators.length, 10); assert.equal(a.burst('full'), false); assert.equal(a.merge('full'), false);
  assert.equal(c.oscillators.length, 10, 'a rejected motif must not leave a partial chord');
  await h.advance(1000);
  for (let i = 0; i < 100; i++) { a.merge(i); a.burst(i); a.rebirth(i); assert(h.active().length <= 12); }
  await h.advance(2200); assert.equal(h.active().length, 0); await finish(h, a);
});

function mobilePlay(h) {
  for (const name of ['firefly-game.js', 'game-gestures.js', 'game-controller.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), { window: h.window, console, Date: { now: h.wallTime } });
  }
  h.window.CavernTracking = { projectVisible: frame => frame.particles.filter((p, i) => frame.visibility?.[i * 4] && p.trackable).map(p => ({ ...p, x: 100, y: 100, scale: 100 })) };
  let picks = 0;
  const play = h.window.createCavernPlay({ seeds: JSON.parse(fs.readFileSync(path.join(__dirname, 'fireflies.json'))),
    renderer: { pickCrystal: () => { picks++; return 0; } } });
  play.setEnabled(true); play.advance(.016, 0, 0);
  function frame() {
    const snapshot = play.snapshot();
    play.useFrame({ width: 400, height: 700, camera: [0, 2, 8], sceneTime: 0, particles: snapshot.particles },
      Uint8Array.from({ length: snapshot.particles.length * 4 }, (_, i) => i % 4 === 0 ? 255 : 0));
  }
  frame(); return { play, frame, picks: () => picks };
}

test('first touch tap unlocks on pointerup and attaches real split audio to the visible split', async () => {
  const h = harness({ activationRequired: true }), { play } = mobilePlay(h);
  const point = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
  play.pointer('down', point, 0); await h.flush();
  h.activate(() => play.pointer('up', point, 90)); await h.flush();
  assert.equal(play.snapshot().particles.filter(p => p.generation === 1).length, 3, 'the tap visually splits the root');
  assert.equal(h.contexts[0].state, 'running', 'mobile AudioContext must be resumed in the activated pointerup stack');
  assert(h.contexts[0].resumeActivations.includes(true)); assert.equal(h.active().length, 2, 'the first visible split must have its two-note sound');
  play.dispose(); await h.advance(200);
});

test('first touch tap on crystal ID zero unlocks and produces its real bell', async () => {
  const h = harness({ activationRequired: true }), { play, picks } = mobilePlay(h);
  const point = { pointerId: 1, pointerType: 'touch', clientX: 350, clientY: 500 };
  play.pointer('down', point, 0); await h.flush();
  h.activate(() => play.pointer('up', point, 110)); await h.flush();
  assert.equal(picks(), 1, 'GPU picking is reached for the crystal');
  assert.equal(h.contexts[0].state, 'running'); assert.equal(h.active().length, 1, 'crystal ID 0 must produce its bell');
  assert(pitch(h.active()[0].frequency.value) >= 74); play.dispose(); await h.advance(200);
});

test('an activated retry reissues resume without replacing a blocked unlock or creating a second context', async () => {
  const h = harness({ activationRequired: true }), a = h.create();
  const first = a.unlock(), c = h.contexts[0]; assert.equal(c.state, 'suspended');
  const retry = h.activate(() => a.unlock({ retry: true }));
  assert.equal(c.state, 'running', 'retry must call resume synchronously in the new activation stack');
  assert.equal(retry, first); assert.equal(await first, true); assert.equal(h.contexts.length, 1);
  await finish(h, a);
});

test('a later touch recovers an interrupted mobile context and preserves explicit mute', async () => {
  const h = harness({ activationRequired: true }), { play, frame } = mobilePlay(h);
  const point = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
  async function tap(at) { frame(); play.pointer('down', point, at); h.activate(() => play.pointer('up', point, at + 90)); await h.flush(); }
  await tap(0); const c = h.contexts[0]; assert.equal(c.state, 'running'); await h.advance(1000);
  c.setState('interrupted'); await tap(1100);
  assert.equal(c.state, 'running'); assert.equal(h.contexts.length, 1); assert.equal(h.active().length, 2);
  await h.advance(1000); play.setMuted(true); const count = c.oscillators.length, resumes = c.resumes;
  await tap(2200); assert.equal(c.resumes, resumes); assert.equal(c.oscillators.length, count); assert.equal(play.audible, false);
  play.setMuted(false); await tap(3300); assert(c.oscillators.length > count); play.dispose(); await h.advance(200);
});

test('touch activation never overrides mute selected before the first interaction', async () => {
  const h = harness({ activationRequired: true }), { play } = mobilePlay(h);
  play.setMuted(true);
  const point = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
  play.pointer('down', point, 0); h.activate(() => play.pointer('up', point, 90)); await h.flush();
  assert.equal(play.snapshot().particles.filter(p => p.generation === 1).length, 3);
  assert.equal(h.contexts.length, 0); assert.equal(play.audible, false); play.dispose();
});

test('a current first tap survives a 400ms cold audio resume without losing its split sound', async () => {
  const h = harness({ activationRequired: true, deferredResume: true }), { play } = mobilePlay(h);
  const point = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
  play.pointer('down', point, 0); h.activate(() => play.pointer('up', point, 90));
  await h.advance(400); h.contexts[0].resolveResumes(); await h.flush();
  assert.equal(h.contexts[0].state, 'running'); assert.equal(h.active().length, 2);
  play.dispose(); await h.advance(200);
});

test('cold audio startup keeps only the most recent tap, never a burst of queued notes', async () => {
  const h = harness({ activationRequired: true, deferredResume: true }), { play } = mobilePlay(h);
  const fly = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
  play.pointer('down', fly, 0); h.activate(() => play.pointer('up', fly, 90)); await h.advance(200);
  const crystal = { ...fly, pointerId: 2, clientX: 350, clientY: 500 };
  play.pointer('down', crystal, 200); h.activate(() => play.pointer('up', crystal, 290));
  await h.advance(400); h.contexts[0].resolveResumes(); await h.flush();
  assert.equal(h.active().length, 1, 'only the current crystal tap should sound');
  assert(pitch(h.active()[0].frequency.value) >= 74); play.dispose(); await h.advance(200);
});

test('reset and excessive startup delay both cancel pending tap feedback', async () => {
  for (const reset of [true, false]) {
    const h = harness({ activationRequired: true, deferredResume: true }), { play } = mobilePlay(h);
    const point = { pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100 };
    play.pointer('down', point, 0); h.activate(() => play.pointer('up', point, 90));
    await h.advance(reset ? 400 : 1600); if (reset) play.reset();
    h.contexts[0].resolveResumes(); await h.flush(); assert.equal(h.active().length, 0);
    play.dispose(); await h.advance(200);
  }
});

test('visibility or mute invalidation cannot strand the first returning gesture on an obsolete pending unlock', async () => {
  for (const kind of ['visibility', 'mute']) {
    const h = harness({ activationRequired: true }), a = h.create(), old = a.unlock();
    if (kind === 'visibility') { await h.hidden(true); await h.hidden(false); }
    else { a.setMuted(true); a.setMuted(false); }
    const fresh = h.activate(() => a.unlock({ retry: true }));
    assert.notEqual(fresh, old); assert.equal(await fresh, true); assert.equal(await old, false);
    assert.equal(a.crystal(0), true); await finish(h, a);
  }
});

test('an obsolete rejected controller unlock cannot overwrite a later successful sound state', async () => {
  const h = harness(), { play } = mobilePlay(h);
  let rejectOld, attempts = 0;
  h.window.createCavernInteractionAudio = () => ({ setVolume() {}, setMuted() {}, release() {}, dispose() {},
    unlock() { return ++attempts === 1 ? new Promise((resolve, reject) => { rejectOld = reject; }) : Promise.resolve(true); } });
  play.unlock(); play.unlock(); await h.flush(); assert.equal(play.audible, true);
  rejectOld(new Error('old activation denied')); await h.flush(); assert.equal(play.audible, true);
  play.dispose();
});
