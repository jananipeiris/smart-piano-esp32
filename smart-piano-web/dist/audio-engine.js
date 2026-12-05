import { frequencyForMidi } from './notes.js';
import { instruments, drumSounds, studioInstrument } from './instruments.js';

const VOICE_LEVEL = .065;
const ATTACK = .008;
const RELEASE = .09;

export function createAudioEngine() {
  let context;
  let master;
  let level = 1;
  let instrument = studioInstrument;
  let liveRevision = 0;
  const live = new Set();
  const samples = new Map();
  const fallbacks = new Map();
  let sustain = false;
  let liveAttack = ATTACK;
  let liveRelease = RELEASE;
  let loadingSamples;

  async function enable() {
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' });
      master = context.createGain();
      master.gain.value = level;
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -5;
      limiter.ratio.value = 12;
      master.connect(limiter).connect(context.destination);
      loadingSamples = Promise.all([...drumSounds.keys(), ...Array.from(instruments.values(), item => item.sample).filter(Boolean)].map(async name => {
        try {
          const response = await fetch(new URL(`./samples/${name}.wav`, import.meta.url));
          if (response.ok) samples.set(name, await context.decodeAudioData(await response.arrayBuffer()));
        } catch { /* The selected instrument or drum can use its synthesized sound. */ }
      }));
    }
    if (context.state !== 'running') await context.resume();
  }

  function start(midi, at = context?.currentTime, end, tone = instrument, velocity = 100) {
    if (context?.state !== 'running') return;
    const attack = end === undefined ? liveAttack : Math.min(liveAttack, (end - at) / 3);
    const buffer = samples.get(tone.sample);
    const source = buffer ? context.createBufferSource() : context.createOscillator();
    const gain = context.createGain();
    const amplitude = VOICE_LEVEL * velocity / 100;
    if (buffer) {
      source.buffer = buffer;
      source.playbackRate.value = 2 ** ((midi - 69) / 12);
      source.loop = Boolean(tone.loop);
      source.loopStart = .2;
      source.loopEnd = 1.2;
    } else {
      source.type = tone.waveform;
      source.frequency.value = frequencyForMidi(midi);
    }
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(amplitude, at + attack);
    source.connect(gain).connect(master);
    const voice = { source, gain, started: at, attack, releasing: false, keyUp: false };
    source.onended = () => {
      voice.ended = true;
      live.delete(voice);
      source.disconnect();
      gain.disconnect();
      voice.onended?.();
    };
    source.start(at);
    if (end !== undefined) {
      gain.gain.setValueAtTime(amplitude, end - attack);
      gain.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
    }
    return voice;
  }

  function release(voice, force = false) {
    if (!voice || voice.releasing || voice.ended) return;
    voice.keyUp = true;
    if (sustain && !force) return;
    voice.releasing = true;
    live.delete(voice);
    const now = context.currentTime;
    const { source, gain, started, attack } = voice;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(VOICE_LEVEL * Math.max(0, Math.min(1, (now - started) / attack)), now);
    gain.gain.linearRampToValueAtTime(0, now + liveRelease);
    source.stop(now + liveRelease);
  }

  function releaseLive() {
    liveRevision++;
    for (const voice of live) release(voice, true);
  }

  function fallbackDrum(name) {
    if (fallbacks.has(name)) return fallbacks.get(name);
    const pitch = { kick: 54, 'low-tom': 90, 'mid-tom': 125, 'high-tom': 175, click: 1050, cowbell: 550, rim: 1200 }[name];
    const decay = name === 'click' ? 85 : ['open-hat', 'crash', 'ride'].includes(name) ? 9 : 26;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 5 / decay), context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / context.sampleRate;
      data[i] = (pitch ? Math.sin(2 * Math.PI * pitch * t) : Math.random() * 2 - 1) * Math.exp(-decay * t);
    }
    fallbacks.set(name, buffer);
    return buffer;
  }

  function hit(name, at = context?.currentTime, accent = false) {
    if (context?.state !== 'running') return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const fallback = name.replace(/^pearl-/, '').replace(/-alt$/, '');
    source.buffer = samples.get(name) ?? samples.get(fallback) ?? fallbackDrum(fallback);
    source.playbackRate.value = accent ? 1.4 : 1;
    gain.gain.value = name === 'click' ? .11 : .19;
    source.connect(gain).connect(master);
    const voice = { source };
    source.onended = () => {
      voice.ended = true;
      source.disconnect();
      gain.disconnect();
      voice.onended?.();
    };
    source.start(at);
    return voice;
  }

  return {
    enable,
    get running() { return context?.state === 'running'; },
    get time() { return context.currentTime; },
    get liveRevision() { return liveRevision; },
    get samplesReady() { return loadingSamples; },
    setLevel(value) {
      level = value;
      if (master) master.gain.setTargetAtTime(level, context.currentTime, .01);
    },
    setInstrument(next) {
      if (next === instrument) return;
      releaseLive();
      instrument = next;
    },
    setEnvelope(attack, releaseTime) {
      liveAttack = attack;
      liveRelease = releaseTime;
    },
    setSustain(enabled) {
      sustain = enabled;
      if (!enabled) for (const voice of live) if (voice.keyUp) release(voice, true);
    },
    releaseLive,
    releaseInput(input) {
      for (const voice of live) if (voice.input === input) release(voice, true);
    },
    startLive(midi, revision, duration) {
      if (revision !== liveRevision) return;
      const at = context?.currentTime;
      const voice = start(midi, at, duration ? at + duration : undefined);
      if (voice) live.add(voice);
      return voice;
    },
    startPreview(midi, duration) {
      const now = context.currentTime;
      return start(midi, now, now + duration);
    },
    schedule: start,
    release,
    hit,
    cancel(voice) { if (voice && !voice.ended) voice.source.stop(); }
  };
}
