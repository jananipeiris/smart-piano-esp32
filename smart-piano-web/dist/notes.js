import { pitchNumber } from './song-sequence.js';

export const notes = ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4', 'C5'];
export const shortcuts = ['A', 'W', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K'];
export const keyMidi = new Map(notes.map(note => [note, pitchNumber(note)]));

export function frequencyForMidi(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}
