export function createNoteEvents({ start, stop, trace }) {
  const active = new Map();
  const identify = (source, key) => `${source}:${key}`;

  function report(event) {
    trace(event, active.values());
  }

  function noteOff({ source, key, note, raw, reason }) {
    const id = identify(source, key);
    const press = active.get(id);
    if (press) active.delete(id);
    report({ source, note: press?.note ?? note, raw, type: 'OFF', result: press ? reason || 'Accepted' : 'Ignored · key not held', voices: 0 });
    if (press) stop(press);
  }

  return {
    active: () => active.values(),
    noteOn({ source, key, note, raw, tap, repeat }) {
      const id = identify(source, key);
      const event = { id, source, key, note, raw, tap, type: 'ON', voices: 0,
        result: repeat ? 'Ignored · keyboard repeat' : active.has(id) ? 'Ignored · key already held' : 'Accepted' };
      if (event.result === 'Accepted') {
        active.set(id, event);
        report(event);
        start(event);
      } else report(event);
    },
    noteOff,
    isHeld: press => active.get(press.id) === press,
    has: (source, key) => active.has(identify(source, key)),
    voiceStarted(press) { press.voices++; report(press); },
    releaseWhere(predicate, reason) {
      for (const press of active.values()) if (predicate(press)) noteOff({ ...press, reason });
    },
    unparsed(raw) { report({ source: 'ESP32', type: '—', raw, result: 'Ignored · no note event', voices: 0 }); }
  };
}
