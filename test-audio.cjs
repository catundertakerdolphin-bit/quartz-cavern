'use strict';
// Behavioral checks for the real sound engine, using Web Audio lifecycle doubles.
// These check scheduling/resources, not the subjective sound of the browser output.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const sourcePath = path.join(__dirname, 'ambient-audio.js');

function harness({ unsupported = false, deferredResume = false, deferredSuspend = false } = {}) {
  let wall = 0, timerId = 0;
  const timers = new Map(), contexts = [], listeners = new Map();
  class Param {
    constructor(value = 0) { this.value = value; this.events = []; }
    setValueAtTime(value, time) { this.value = value; this.events.push(['set', value, time]); }
    linearRampToValueAtTime(value, time) { this.value = value; this.events.push(['linear', value, time]); }
    exponentialRampToValueAtTime(value, time) { this.value = value; this.events.push(['exponential', value, time]); }
    setTargetAtTime(value, time, constant) { this.value = value; this.events.push(['target', value, time, constant]); }
    cancelScheduledValues(time) { this.events.push(['cancel', time]); }
    cancelAndHoldAtTime(time) { this.events.push(['hold', time]); }
  }
  class Node {
    constructor(context, kind) {
      this.context = context; this.kind = kind; this.connections = []; this.disconnected = false;
      context.nodes.push(this);
    }
    connect(other) { this.connections.push(other); return other; }
    disconnect() { this.connections = []; this.disconnected = true; }
  }
  class Context {
    constructor() {
      this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 24000;
      this.nodes = []; this.oscillators = []; this.events = new Map();
      this.resumes = 0; this.suspends = 0; this.closes = 0; this.buffers = 0; this.pendingResumes = []; this.pendingSuspends = [];
      this.destination = new Node(this, 'destination'); contexts.push(this);
    }
    addEventListener(name, fn) { this.events.set(name, fn); }
    removeEventListener(name) { this.events.delete(name); }
    setState(state) { this.state = state; this.events.get('statechange')?.(); }
    resume() {
      this.resumes++;
      if (deferredResume) return new Promise(resolve => this.pendingResumes.push(() => {
        if (this.state !== 'closed') this.setState('running'); resolve();
      }));
      this.setState('running'); return Promise.resolve();
    }
    resolveResumes() { this.pendingResumes.splice(0).forEach(fn => fn()); }
    suspend() {
      this.suspends++;
      if (deferredSuspend) return new Promise(resolve => this.pendingSuspends.push(() => {
        if (this.state !== 'closed') this.setState('suspended'); resolve();
      }));
      if (this.state !== 'closed') this.setState('suspended'); return Promise.resolve();
    }
    resolveSuspends() { this.pendingSuspends.splice(0).forEach(fn => fn()); }
    close() { this.closes++; this.setState('closed'); return Promise.resolve(); }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
    createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Param(350); n.Q = new Param(1); return n; }
    createStereoPanner() { const n = new Node(this, 'panner'); n.pan = new Param(); return n; }
    createConvolver() { return new Node(this, 'convolver'); }
    createDynamicsCompressor() {
      const n = new Node(this, 'compressor');
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Param();
      return n;
    }
    createBuffer(channels, length, sampleRate) {
      this.buffers++;
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { sampleRate, length, duration: length / sampleRate, numberOfChannels: channels, getChannelData: c => data[c] };
    }
    createOscillator() {
      const n = new Node(this, 'oscillator');
      n.frequency = new Param(440); n.detune = new Param(); n.started = false; n.ended = false; n.stopTime = Infinity;
      n.start = time => { assert(!n.started, 'oscillator started twice'); n.started = true; n.startTime = time; };
      n.stop = (time = this.currentTime) => { n.stopTime = time; this.endDue(); };
      this.oscillators.push(n); return n;
    }
    endDue() {
      for (const n of this.oscillators) if (!n.ended && n.stopTime <= this.currentTime) {
        n.ended = true; n.onended?.();
      }
    }
  }
  const document = {
    hidden: false,
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name),
  };
  const window = {
    AudioContext: unsupported ? undefined : Context,
    document,
    setTimeout(fn, ms) { timers.set(++timerId, { fn, at: wall + ms }); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  };
  const sandbox = { window, document, console, Math, Float32Array, Set, Map, Promise,
    setTimeout: window.setTimeout, clearTimeout: window.clearTimeout };
  assert(fs.existsSync(sourcePath), 'ambient-audio.js must implement the requested Web Audio engine');
  vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), sandbox, { filename: sourcePath });
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  function moveTo(next) {
    const elapsed = (next - wall) / 1000; wall = next;
    for (const c of contexts) if (c.state === 'running') { c.currentTime += elapsed; c.endDue(); }
  }
  async function advance(ms) {
    const end = wall + ms;
    for (let count = 0; count < 10000; count++) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      moveTo(next[1].at); timers.delete(next[0]); next[1].fn(); await flush();
    }
    moveTo(end); await flush();
  }
  async function hidden(value) { document.hidden = value; listeners.get('visibilitychange')?.(); await flush(); }
  return { window, document, contexts, timers, listeners, advance, hidden, flush,
    create: () => window.createCavernAudio(),
    activeOscillators: () => contexts.flatMap(c => c.oscillators).filter(n => n.started && !n.ended),
  };
}

test('loading and creating the engine is silent and lazy; duplicate starts share one context', async () => {
  const h = harness(), a = h.create();
  assert.equal(h.contexts.length, 0); assert.equal(h.timers.size, 0);
  await Promise.all([a.start(), a.start(), a.start()]);
  assert.equal(h.contexts.length, 1); assert.equal(h.contexts[0].buffers, 1);
  assert(h.activeOscillators().length > 0);
  await a.dispose();
});

test('stop during pending resume does not start a ghost soundscape', async () => {
  const h = harness({ deferredResume: true }), a = h.create();
  const first = a.start(), second = a.start();
  assert.equal(h.contexts[0].resumes, 1);
  a.stop(); h.contexts[0].resolveResumes(); await Promise.all([first, second]); await h.advance(4000);
  assert.equal(h.activeOscillators().length, 0); assert.equal(h.timers.size, 0);
  assert.equal(h.contexts[0].state, 'suspended'); await a.dispose();
});

test('start-stop-start racing resume creates one current run and leaves no retired resources', async () => {
  const h = harness({ deferredResume: true }), a = h.create();
  const first = a.start(); a.stop(); const latest = a.start();
  h.contexts[0].resolveResumes(); await Promise.all([first, latest]);
  assert(h.activeOscillators().length > 0); assert(h.activeOscillators().length <= 12);
  a.stop(); await h.advance(5000);
  assert.equal(h.activeOscillators().length, 0); assert.equal(h.timers.size, 0); await a.dispose();
});

test('stop fades using audio time; rapid restart retains one buffer and cleans old voices', async () => {
  const h = harness(), a = h.create(); await a.start(); await h.advance(9000);
  const firstVoices = h.activeOscillators().slice(); const context = h.contexts[0];
  a.stop();
  assert(firstVoices.some(n => n.stopTime > context.currentTime), 'stop should fade before oscillator shutdown');
  await a.start(); await h.advance(5000);
  assert(firstVoices.every(n => n.ended && n.disconnected));
  assert.equal(context.buffers, 1); assert.equal(context.state, 'running');
  a.stop(); await h.advance(5000);
  assert.equal(h.timers.size, 0); assert.equal(h.activeOscillators().length, 0); await a.dispose();
});

test('volume clamps and ignores invalid input without creating context', async () => {
  const h = harness(), a = h.create(); a.setVolume(5); assert.equal(h.contexts.length, 0); await a.start();
  const c = h.contexts[0], volume = c.nodes.find(n => n.kind === 'gain' && n.connections.includes(c.destination));
  assert(volume, 'final gain must control destination volume'); assert.equal(volume.gain.value, 2.55);
  a.setVolume(-3); assert.equal(volume.gain.value, 0);
  a.setVolume(.4); const valid = volume.gain.value; assert.equal(valid, .4 * 2.55);
  a.setVolume(NaN); assert.equal(volume.gain.value, valid); await a.dispose();
});

test('restart waits out an in-flight suspend rather than leaving an enabled but silent scene', async () => {
  const h = harness({ deferredSuspend: true }), a = h.create(); await a.start();
  a.stop(); await h.advance(2900); const c = h.contexts[0];
  assert.equal(c.pendingSuspends.length, 1);
  const restarting = a.start(); await h.flush();
  c.resolveSuspends(); await restarting; await h.flush();
  assert.equal(c.state, 'running'); assert(h.activeOscillators().length > 0);
  await a.dispose();
});

test('hidden tabs stop scheduling and suspend; visibility resumes only while enabled', async () => {
  const h = harness(), a = h.create(); await a.start(); await h.hidden(true); await h.advance(2000);
  assert.equal(h.contexts[0].state, 'suspended'); assert.equal(h.timers.size, 0); assert.equal(h.activeOscillators().length, 0);
  await h.hidden(false); assert.equal(h.contexts[0].state, 'running'); assert(h.activeOscillators().length > 0);
  await h.hidden(true); a.stop(); await h.advance(4000); const resumes = h.contexts[0].resumes;
  await h.hidden(false); assert.equal(h.contexts[0].resumes, resumes); assert.equal(h.activeOscillators().length, 0); await a.dispose();
});

test('audio interruptions clear scheduling; a running context restores only an enabled scene', async () => {
  const h = harness(), a = h.create(); await a.start(); const c = h.contexts[0];
  c.setState('interrupted'); await h.flush();
  assert.equal(h.activeOscillators().length, 0); assert.equal(h.timers.size, 0);
  c.setState('running'); await h.flush(); assert(h.activeOscillators().length > 0);
  a.stop(); await h.advance(5000); c.setState('running'); await h.flush();
  assert.equal(h.activeOscillators().length, 0); await a.dispose();
});

test('dispose cancels every timer, source and listener, including an unfinished start', async () => {
  for (const deferredResume of [false, true]) {
    const h = harness({ deferredResume }), a = h.create(), pending = a.start();
    if (!deferredResume) await pending;
    await a.dispose(); h.contexts[0].resolveResumes(); await pending; await h.advance(6000);
    assert.equal(h.contexts[0].state, 'closed'); assert.equal(h.contexts[0].closes, 1);
    assert.equal(h.activeOscillators().length, 0); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
    assert(h.contexts[0].nodes.filter(n => n.kind !== 'destination').every(n => n.disconnected));
    await assert.rejects(a.start(), /disposed/i);
  }
});

test('unsupported browsers reject explicitly without timers or a half-created graph', async () => {
  const h = harness({ unsupported: true }), a = h.create();
  await assert.rejects(a.start(), /Web Audio|supported/i);
  assert.equal(h.contexts.length, 0); assert.equal(h.timers.size, 0); await a.dispose();
});

test('long-running music stays bounded, low in pitch, and schedules soft attacks', async () => {
  const h = harness(), a = h.create(); await a.start();
  for (let i = 0; i < 24; i++) {
    await h.advance(10000); assert(h.activeOscillators().length < 64, 'voices must not accumulate indefinitely');
  }
  const c = h.contexts[0];
  assert(c.oscillators.length > 30, 'the soundscape should continue generating');
  assert(c.oscillators.every(o => o.frequency.value > 40 && o.frequency.value < 1500));
  const envelopes = c.nodes.filter(n => n.kind === 'gain' && n.gain.events.some(e => e[0] === 'linear' && e[1] > 0 && e[1] < .1));
  assert(envelopes.length > 10);
  for (const node of envelopes) {
    const zero = node.gain.events.find(e => e[0] === 'set' && e[1] === 0);
    const attack = node.gain.events.find(e => e[0] === 'linear' && e[1] > 0 && e[1] < .1);
    if (zero && attack) assert(attack[2] - zero[2] >= 4, 'no sharp note attacks');
  }
  await a.dispose(); assert.equal(h.timers.size, 0);
});
