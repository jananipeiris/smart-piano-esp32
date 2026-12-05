import { instruments } from './instruments.js';
import { createSequence } from './song-sequence.js';

export const BUTTON_VELOCITY = 100;
export const RECORDING_FORMAT = 'smart-piano-recording';
export const MAX_DURATION = 24 * 60 * 60 * 1000;
const MAX_NOTES = 10000;

export function normalizeRecording(data) {
  if (data?.format !== RECORDING_FORMAT || data.version !== 1 || typeof data.title !== 'string' ||
      !data.title.trim() || data.title.length > 120 || !Array.isArray(data.notes) || data.notes.length > MAX_NOTES ||
      !Number.isFinite(data.durationMs) || data.durationMs < 0 || data.durationMs > MAX_DURATION) {
    throw new Error('Invalid Smart Piano recording. Use a version 1 recording JSON file.');
  }
  const notes = data.notes.map((note, index) => {
    if (!note || !Number.isInteger(note.pitch) || note.pitch < 0 || note.pitch > 127 ||
        !Number.isFinite(note.startMs) || !Number.isFinite(note.endMs) || note.startMs < 0 ||
        note.endMs <= note.startMs || note.endMs > data.durationMs ||
        !Number.isInteger(note.velocity) || note.velocity < 1 || note.velocity > 127 || !instruments.has(note.instrument)) {
      throw new Error(`Invalid note ${index + 1}. Use MIDI pitch 0–127, valid start/end times, velocity 1–127, and a Studio instrument.`);
    }
    const { pitch, startMs, endMs, velocity, instrument } = note;
    return { pitch, startMs, endMs, durationMs: endMs - startMs, velocity, instrument };
  }).sort((a, b) => a.startMs - b.startMs);
  return { format: RECORDING_FORMAT, version: 1, title: data.title.trim(), durationMs: data.durationMs, notes };
}

export function recordingSequence(recording, shift = 0) {
  return createSequence(recording.notes.map(note => ({ ...note, pitch: note.pitch + shift })), recording.durationMs);
}

export function createRecorder(clock = () => performance.now()) {
  let take;
  const elapsed = () => Math.min(MAX_DURATION - 1, Math.max(0, clock() - take.origin));

  function close(key, time) {
    const note = take.held.get(key);
    if (!note) return;
    note.endMs = Math.max(note.startMs + .001, time);
    take.held.delete(key);
  }

  function closeHeld() {
    if (!take) return;
    const time = elapsed();
    for (const key of take.held.keys()) close(key, time);
  }

  return {
    get session() { return take; },
    start() { take = { origin: clock(), notes: [], held: new Map() }; },
    noteOn(session, key, pitch, instrument) {
      if (!take || session !== take || take.held.has(key)) return;
      if (take.notes.length >= MAX_NOTES || clock() - take.origin >= MAX_DURATION) return 'limit';
      const note = { pitch, startMs: elapsed(), velocity: BUTTON_VELOCITY, instrument };
      take.notes.push(note);
      take.held.set(key, note);
    },
    noteOff(key) { if (take) close(key, elapsed()); },
    closeHeld,
    stop() {
      if (!take) return;
      closeHeld();
      let end = elapsed();
      for (const note of take.notes) end = Math.max(end, note.endMs);
      const recording = normalizeRecording({ format: RECORDING_FORMAT, version: 1,
        title: 'Untitled recording', durationMs: end, notes: take.notes });
      take = undefined;
      return recording;
    }
  };
}
