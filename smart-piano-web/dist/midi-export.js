const programs = { studio: 80, piano: 0, electric: 4, organ: 16, guitar: 24, strings: 48, synth: 81, bass: 33 };

function variable(value) {
  const bytes = [value & 127];
  while ((value >>>= 7)) bytes.unshift((value & 127) | 128);
  return bytes;
}

export function exportRecordingMidi(recording) {
  const channels = [];
  const events = [[0, -2, [0xff, 0x51, 3, 0x0f, 0x42, 0x40]]];
  let endTick = Math.round(recording.durationMs);
  // Use a separate MIDI channel when the same pitch overlaps. Channel 10 is percussion.
  for (const note of recording.notes) {
    const start = Math.round(note.startMs);
    const end = Math.max(start + 1, Math.round(note.endMs));
    let channel = channels.find(item => item.instrument === note.instrument && (item.ends.get(note.pitch) ?? -1) <= start);
    if (!channel) {
      if (channels.length >= 15) throw new Error('This performance needs more than 15 MIDI playback channels. Use JSON to preserve all notes.');
      const number = channels.length + Number(channels.length >= 9);
      channel = { number, instrument: note.instrument, ends: new Map() };
      channels.push(channel);
      events.push([0, -1, [0xc0 | number, programs[note.instrument]]]);
    }
    channel.ends.set(note.pitch, end);
    events.push([start, 1, [0x90 | channel.number, note.pitch, note.velocity]], [end, 0, [0x80 | channel.number, note.pitch, 0]]);
    endTick = Math.max(endTick, end);
  }
  events.push([endTick, 2, [0xff, 0x2f, 0]]);
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const data = [];
  let last = 0;
  for (const [tick, , bytes] of events) {
    data.push(...variable(tick - last), ...bytes);
    last = tick;
  }
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 3, 232, 0x4d, 0x54, 0x72, 0x6b];
  return Uint8Array.from([...header, data.length >>> 24, data.length >>> 16 & 255, data.length >>> 8 & 255, data.length & 255, ...data]);
}
