import { instruments } from './instruments.js';
import { createSequence, fitSong } from './song-sequence.js';

export function exportSong(song) {
  const { title, sequence, shift, tempos } = song;
  return JSON.stringify({ format: 'keynote-studio-song', version: 1, title, sequence, shift, tempos }, null, 2);
}

export function importSong(text) {
  const data = JSON.parse(text);
  if (data?.format !== 'keynote-studio-song' || data.version !== 1 || typeof data.title !== 'string' ||
      !data.title.trim() || data.title.length > 120 || !Array.isArray(data.sequence?.notes) ||
      !Number.isFinite(data.sequence.durationMs) || data.sequence.durationMs < 0 || !Number.isInteger(data.shift) ||
      !Array.isArray(data.tempos)) throw new Error('Choose a valid Keynote Studio song JSON file.');

  const notes = data.sequence.notes.map(note => {
    if (!note || !Number.isFinite(note.startMs) || !Number.isFinite(note.durationMs) ||
        (note.instrument !== undefined && !instruments.has(note.instrument)) ||
        (note.velocity !== undefined && (!Number.isInteger(note.velocity) || note.velocity < 1 || note.velocity > 127))) {
      throw new Error('The song backup contains invalid note data.');
    }
    const { pitch, startMs, durationMs, instrument, velocity } = note;
    return { pitch, startMs, durationMs, instrument, velocity };
  });
  const sequence = createSequence(notes, data.sequence.durationMs);
  if (data.sequence.percussion === true) sequence.percussion = true;
  if (data.shift && (sequence.percussion || !fitSong(sequence).shifts.includes(data.shift))) {
    throw new Error('The saved pitch shift is invalid for this song.');
  }
  const tempos = data.tempos.map(tempo => {
    if (!tempo || !Number.isFinite(tempo.atMs) || tempo.atMs < 0 || !Number.isFinite(tempo.bpm) || tempo.bpm <= 0) {
      throw new Error('The song backup contains invalid tempo data.');
    }
    return { atMs: tempo.atMs, bpm: tempo.bpm };
  });
  return { title: data.title.trim(), sequence, shift: data.shift, tempos, source: { type: 'backup' } };
}
