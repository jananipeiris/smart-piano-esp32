import { createSequence } from './song-sequence.js';

function readTrack(view, start, end) {
  let position = start;
  let tick = 0;
  let running = 0;
  let name = '';
  const tempos = [];
  const notes = [];
  const held = new Map();

  function byte() {
    if (position >= end) throw new Error('Truncated MIDI track.');
    return view.getUint8(position++);
  }

  function variable() {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const part = byte();
      value = value * 128 + (part & 127);
      if (part < 128) return value;
    }
    throw new Error('Invalid MIDI variable-length value.');
  }

  function data() {
    const value = byte();
    if (value >= 128) throw new Error('Invalid MIDI channel data.');
    return value;
  }

  while (position < end) {
    tick += variable();
    let status = byte();
    if (status < 128) {
      if (!running) throw new Error('MIDI track has invalid running status.');
      position--;
      status = running;
    }
    running = status < 240 ? status : 0;
    if (status === 255) {
      const kind = byte();
      const length = variable();
      if (length > end - position) throw new Error('Truncated MIDI metadata.');
      if (kind === 47) {
        if (length !== 0) throw new Error('Invalid MIDI end-of-track event.');
        break;
      }
      if (kind === 3 && !name) {
        name = new TextDecoder().decode(new Uint8Array(view.buffer, position, Math.min(length, 120))).trim();
      }
      if (kind === 81) {
        if (length !== 3) throw new Error('Invalid MIDI tempo event.');
        const micros = view.getUint8(position) * 65536 + view.getUint16(position + 1);
        if (!micros) throw new Error('MIDI tempo must be positive.');
        tempos.push({ tick, micros });
      }
      position += length;
      continue;
    }
    if (status === 240 || status === 247) {
      const length = variable();
      if (length > end - position) throw new Error('Truncated MIDI system-exclusive event.');
      position += length;
      continue;
    }
    if (status >= 240) throw new Error('Unsupported event in MIDI track.');
    const kind = status >> 4;
    const key = data();
    const value = kind === 12 || kind === 13 ? 0 : data();
    if (kind !== 8 && kind !== 9) continue;
    const channel = status & 15;
    const id = channel * 128 + key;
    if (kind === 9 && value) {
      const queue = held.get(id) ?? [];
      const note = { pitch: key, channel, startTick: tick, endTick: null };
      queue.push(note);
      held.set(id, queue);
      notes.push(note);
    } else {
      const queue = held.get(id);
      if (!queue?.length) continue;
      queue.shift().endTick = tick;
      if (!queue.length) held.delete(id);
    }
  }
  return { name, notes, tempos, endTick: tick };
}

export function parseMidi(buffer) {
  const view = new DataView(buffer);
  if (view.byteLength < 14 || view.getUint32(0) !== 0x4d546864) throw new Error('Choose a Standard MIDI File (.mid or .midi).');
  const headerLength = view.getUint32(4);
  const format = view.getUint16(8);
  const count = view.getUint16(10);
  const division = view.getUint16(12);
  if (headerLength < 6 || headerLength > view.byteLength - 8 || format > 2 || !count || !division || (format === 0 && count !== 1)) {
    throw new Error('Invalid Standard MIDI File header.');
  }
  const tracks = [];
  let offset = 8 + headerLength;
  while (tracks.length < count && offset + 8 <= view.byteLength) {
    const kind = view.getUint32(offset);
    const length = view.getUint32(offset + 4);
    const end = offset + 8 + length;
    if (end > view.byteLength) throw new Error('Truncated MIDI chunk.');
    if (kind === 0x4d54726b) tracks.push(readTrack(view, offset + 8, end));
    offset = end;
  }
  if (tracks.length !== count) throw new Error('MIDI file is missing track data.');
  return { format, division, tracks };
}

function tempoClock(division, changes) {
  const segments = [{ tick: 0, micros: 500000, atMs: 0 }];
  if (division & 0x8000) {
    const code = 256 - (division >> 8);
    const frames = code === 29 ? 30000 / 1001 : code;
    const ticksPerFrame = division & 255;
    if (![24, 25, 29, 30].includes(code) || !ticksPerFrame) throw new Error('Invalid MIDI SMPTE time division.');
    return { toMs: tick => tick * 1000 / (frames * ticksPerFrame), tempos: [], timing: 'SMPTE' };
  }
  const span = (ticks, micros) => ticks * micros / (division * 1000);
  for (const change of changes.slice().sort((a, b) => a.tick - b.tick)) {
    const last = segments.at(-1);
    if (change.tick === last.tick) last.micros = change.micros;
    else segments.push({ ...change, atMs: last.atMs + span(change.tick - last.tick, last.micros) });
  }
  function toMs(tick) {
    let low = 0;
    let high = segments.length;
    while (high - low > 1) {
      const middle = Math.floor((high + low) / 2);
      if (segments[middle].tick <= tick) low = middle;
      else high = middle;
    }
    const segment = segments[low];
    return segment.atMs + span(tick - segment.tick, segment.micros);
  }
  return { toMs, tempos: segments.map(({ atMs, micros }) => ({ atMs, bpm: 60000000 / micros })), timing: 'PPQN' };
}

export function midiTrackSequence(midi, trackIndex, channel) {
  const track = midi.tracks[trackIndex];
  const changes = midi.format === 2 ? track.tempos : midi.tracks.flatMap(item => item.tempos);
  const { toMs, tempos, timing } = tempoClock(midi.division, changes);
  const selected = track.notes.filter(note => channel === undefined ? note.channel !== 9 : note.channel === channel);
  if (selected.some(note => note.endTick === null || note.endTick === note.startTick)) {
    throw new Error('This track has notes with missing releases or zero duration. Choose another track or repair the MIDI file.');
  }
  const notes = selected.map(({ pitch, startTick, endTick }) => {
    const startMs = toMs(startTick);
    return { pitch, startMs, durationMs: toMs(endTick) - startMs };
  });
  const sequence = createSequence(notes, toMs(track.endTick));
  if (channel === 9) sequence.percussion = true;
  return { sequence, tempos, timing };
}
