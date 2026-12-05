export const scales = new Map([
  ['major', { name: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] }],
  ['minor', { name: 'Natural minor', intervals: [0, 2, 3, 5, 7, 8, 10] }],
  ['harmonic-minor', { name: 'Harmonic minor', intervals: [0, 2, 3, 5, 7, 8, 11] }],
  ['major-pentatonic', { name: 'Major pentatonic', intervals: [0, 2, 4, 7, 9] }],
  ['minor-pentatonic', { name: 'Minor pentatonic', intervals: [0, 3, 5, 7, 10] }],
  ['blues', { name: 'Blues', intervals: [0, 3, 5, 6, 7, 10] }]
]);

export function inScale(midi, tonic, scale) {
  return scales.get(scale)?.intervals.includes(((midi - tonic) % 12 + 12) % 12) ?? false;
}
