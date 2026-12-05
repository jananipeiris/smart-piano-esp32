export const studioInstrument = Object.freeze({ name: 'Studio triangle', waveform: 'triangle' });

export const instruments = new Map([
  ['studio', studioInstrument],
  ['piano', { name: 'Acoustic piano', waveform: 'triangle', sample: 'piano' }],
  ['electric', { name: 'Electric piano', waveform: 'sine', sample: 'electric' }],
  ['organ', { name: 'Organ', waveform: 'sine', sample: 'organ', loop: true }],
  ['guitar', { name: 'Guitar', waveform: 'triangle', sample: 'guitar' }],
  ['strings', { name: 'Strings', waveform: 'sawtooth', sample: 'strings', loop: true }],
  ['synth', { name: 'Synthesizer', waveform: 'square', sample: 'synth', loop: true }],
  ['bass', { name: 'Bass', waveform: 'triangle', sample: 'bass', loop: true }]
]);

export const drumSounds = new Map([
  ['kick', 'Kick'], ['snare', 'Snare'], ['closed-hat', 'Closed hi-hat'], ['open-hat', 'Open hi-hat'],
  ['clap', 'Clap'], ['low-tom', 'Low tom'], ['mid-tom', 'Mid tom'], ['high-tom', 'High tom'],
  ['crash', 'Crash'], ['ride', 'Ride'], ['rim', 'Rimshot'], ['cowbell', 'Cowbell'], ['shaker', 'Shaker']
]);

export const acousticDrums = new Map([
  ['pearl-kick', 'Acoustic kick'], ['pearl-snare', 'Acoustic snare'], ['pearl-closed-hat', 'Acoustic closed hi-hat'],
  ['pearl-open-hat', 'Acoustic open hi-hat'], ['pearl-snare-alt', 'Acoustic snare 2'], ['pearl-low-tom', 'Acoustic low tom'],
  ['pearl-mid-tom', 'Acoustic mid tom'], ['pearl-high-tom', 'Acoustic high tom'], ['pearl-crash', 'Acoustic crash'],
  ['pearl-ride', 'Acoustic ride'], ['pearl-splash', 'Acoustic splash'], ['pearl-crash-alt', 'Acoustic crash 2'],
  ['pearl-ride-alt', 'Acoustic ride 2']
]);
for (const [id, name] of acousticDrums) drumSounds.set(id, name);

export function gmDrum(pitch) {
  if (pitch === 35 || pitch === 36) return 'kick';
  if (pitch === 37) return 'rim';
  if (pitch === 39) return 'clap';
  if (pitch === 38 || pitch === 40) return 'snare';
  if (pitch === 42 || pitch === 44) return 'closed-hat';
  if (pitch === 46) return 'open-hat';
  if ([41, 43].includes(pitch)) return 'low-tom';
  if ([45, 47].includes(pitch)) return 'mid-tom';
  if ([48, 50].includes(pitch)) return 'high-tom';
  if ([49, 52, 55, 57].includes(pitch)) return 'crash';
  if ([51, 53, 59].includes(pitch)) return 'ride';
  return pitch === 56 ? 'cowbell' : 'shaker';
}
