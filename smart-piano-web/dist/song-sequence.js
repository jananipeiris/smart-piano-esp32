const pitches = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const LOW_KEY = 60;
export const HIGH_KEY = 72;
const MAX_NOTES = 10000;

export function pitchName(pitch) {
  return pitches[pitch % 12] + (Math.floor(pitch / 12) - 1);
}

export function pitchNumber(token) {
  const match = /^([A-G])([#B]?)(-?\d+)$/.exec(token.replaceAll('♯', '#').replaceAll('♭', 'b').toUpperCase());
  if (!match) return undefined;
  const pitch = (Number(match[3]) + 1) * 12 + pitches.indexOf(match[1]) + (match[2] === '#' ? 1 : match[2] === 'B' ? -1 : 0);
  return Number.isInteger(pitch) && pitch >= 0 && pitch <= 127 ? pitch : undefined;
}

// Importers provide absolute milliseconds. Rests represent gaps with no sounding notes.
export function createSequence(notes, endMs = 0) {
  if (!notes.length) throw new Error('This sequence has no notes.');
  if (notes.length > MAX_NOTES) throw new Error('Choose a sequence with at most 10,000 notes.');
  const ordered = notes.slice().sort((a, b) => a.startMs - b.startMs || a.pitch - b.pitch);
  const rests = [];
  let soundingUntil = 0;
  for (const note of ordered) {
    if (!Number.isInteger(note.pitch) || note.pitch < 0 || note.pitch > 127 ||
        !Number.isFinite(note.startMs + note.durationMs) || note.startMs < 0 || note.durationMs <= 0) {
      throw new Error('Notes need a valid pitch, nonnegative start and positive duration.');
    }
    if (note.startMs > soundingUntil) rests.push({ startMs: soundingUntil, durationMs: note.startMs - soundingUntil });
    soundingUntil = Math.max(soundingUntil, note.startMs + note.durationMs);
  }
  if (endMs > soundingUntil) rests.push({ startMs: soundingUntil, durationMs: endMs - soundingUntil });
  return { notes: ordered, rests, durationMs: Math.max(endMs, soundingUntil) };
}

export function parsePastedSong(text, bpm) {
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300) throw new Error('Enter a tempo between 20 and 300 BPM.');
  const beatMs = 60000 / bpm;
  let startMs = 0;
  const notes = [];
  for (const [index, token] of text.split(/[\s,]+/).filter(Boolean).entries()) {
    if (!/^rest$/i.test(token)) {
      const pitch = pitchNumber(token);
      if (pitch === undefined) throw new Error(`Invalid note ${index + 1}: ${token}. Use note names or REST.`);
      notes.push({ pitch, startMs, durationMs: beatMs });
    }
    startMs += beatMs;
  }
  return createSequence(notes, startMs);
}

export function parseTimedEdits(text, endMs) {
  const notes = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map((line, index) => {
    const [name, start, duration, ...extra] = line.split(/[\s,]+/);
    const pitch = pitchNumber(name);
    if (pitch === undefined || start === undefined || duration === undefined || extra.length ||
        !Number.isFinite(Number(start) + Number(duration)) || Number(start) < 0 || Number(duration) <= 0) {
      throw new Error(`Invalid editor line ${index + 1}. Enter a pitch, start in ms, and positive duration in ms.`);
    }
    return { pitch, startMs: Number(start), durationMs: Number(duration) };
  });
  return createSequence(notes, endMs);
}

export function fitSong(sequence, shift = 0) {
  let low = Infinity;
  let high = -Infinity;
  const outside = new Set();
  for (const { pitch } of sequence.notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
    if (pitch + shift < LOW_KEY || pitch + shift > HIGH_KEY) outside.add(pitch + shift);
  }
  const shifts = [];
  for (let offset = LOW_KEY - low; offset <= HIGH_KEY - high; offset++) shifts.push(offset);
  return { outside: [...outside].sort((a, b) => a - b).map(pitchName), shifts };
}

export function transposeSequence(sequence, shift) {
  return { ...sequence, notes: sequence.notes.map(note => ({ ...note, pitch: note.pitch + shift })) };
}
