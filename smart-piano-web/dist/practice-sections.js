import { createSequence, fitSong, pitchName } from './song-sequence.js';

export function groupOnsets(notes) {
  const groups = [];
  for (const note of notes) {
    const previous = groups.at(-1);
    if (previous?.startMs === note.startMs) previous.notes.push(note);
    else groups.push({ startMs: note.startMs, notes: [note] });
  }
  return groups;
}

export function practiceSections(sequence) {
  if (fitSong(sequence).shifts.length) return [];
  const sections = [];
  let section = [];
  let low = Infinity;
  let high = -Infinity;

  function finish() {
    if (!section.length) return;
    const offset = section[0].startMs;
    const slice = createSequence(section.map(note => ({ ...note, startMs: note.startMs - offset })));
    sections.push({ sequence: slice, label: `${(offset / 1000).toFixed(1)} s · ${pitchName(low)}–${pitchName(high)}` });
    section = [];
    low = Infinity;
    high = -Infinity;
  }

  for (const group of groupOnsets(sequence.notes)) {
    const start = group.notes[0].pitch;
    const end = group.notes.at(-1).pitch;
    if (Math.max(high, end) - Math.min(low, start) > 12) finish();
    section.push(...group.notes);
    low = Math.min(low, start);
    high = Math.max(high, end);
    if (high - low > 12) finish();
  }
  finish();
  return sections;
}
