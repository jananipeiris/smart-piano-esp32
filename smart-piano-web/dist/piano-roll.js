import { HIGH_KEY, LOW_KEY, pitchName } from './song-sequence.js';

export function drawPianoRoll(canvas, sequence) {
  if (!sequence) return;
  const { notes, rests, durationMs } = sequence;
  let low = LOW_KEY;
  let high = HIGH_KEY;
  for (const { pitch } of notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
  }
  const lane = 18;
  const labelWidth = 48;
  const top = 25;
  const width = Math.max(660, Math.min(1800, Math.ceil(durationMs / 30)));
  const height = top + (high - low + 1) * lane;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return;
  const x = ms => labelWidth + ms / durationMs * (width - labelWidth - 8);
  context.fillStyle = '#151922';
  context.fillRect(0, 0, width, height);
  context.font = '11px system-ui';
  for (let pitch = high; pitch >= low; pitch--) {
    const y = top + (high - pitch) * lane;
    context.fillStyle = pitchName(pitch).includes('#') ? '#242b37' : '#313a49';
    context.fillRect(0, y, width, lane - 1);
    context.fillStyle = '#e9edfa';
    context.fillText(pitchName(pitch), 6, y + 13);
  }
  context.fillStyle = '#14182180';
  for (const rest of rests) context.fillRect(x(rest.startMs), top, x(rest.startMs + rest.durationMs) - x(rest.startMs), height - top);
  context.strokeStyle = '#858a973d';
  context.fillStyle = '#e9edfa';
  for (let index = 0; index <= 5; index++) {
    const ms = durationMs * index / 5;
    const position = x(ms);
    context.fillText(`${(ms / 1000).toFixed(1)}s`, Math.min(position, width - 47), 16);
    context.beginPath();
    context.moveTo(position, top);
    context.lineTo(position, height);
    context.stroke();
  }
  for (const note of notes) {
    const y = top + (high - note.pitch) * lane + 3;
    context.fillStyle = note.pitch < LOW_KEY || note.pitch > HIGH_KEY ? '#ffad9b' : '#d5eb83';
    context.fillRect(x(note.startMs), y, Math.max(1, x(note.startMs + note.durationMs) - x(note.startMs)), lane - 6);
  }
}
