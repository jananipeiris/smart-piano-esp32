import { notes, shortcuts } from './notes.js';
import { acousticDrums, drumSounds, instruments } from './instruments.js';

const drumKits = new Map([
  ['acoustic', { name: 'Pearl Acoustic', sounds: [...acousticDrums.keys()] }],
  ['standard', { name: 'Standard kit', sounds: [...drumSounds.keys()].slice(0, notes.length) }],
  ['beat', { name: 'Beat kit', sounds: ['kick', 'clap', 'snare', 'closed-hat', 'open-hat', 'shaker', 'rim', 'cowbell', 'low-tom', 'mid-tom', 'high-tom', 'crash', 'ride'] }],
  ['live', { name: 'Live kit', sounds: ['kick', 'snare', 'closed-hat', 'ride', 'crash', 'high-tom', 'mid-tom', 'low-tom', 'open-hat', 'rim', 'clap', 'cowbell', 'shaker'] }]
]);

export function setupDrumMode(section, audio, load, save, piano) {
  const find = name => section.querySelector('#drum-' + name);
  const grid = find('pads');
  const kit = find('kit');
  const tempo = find('tempo');
  const bars = find('bars');
  const metronome = find('metronome');
  const record = find('record');
  const play = find('play');
  const stop = find('stop');
  const clear = find('clear');
  const saved = load('drum-pattern', {});
  const validBars = [1, 2, 4];
  bars.value = validBars.includes(saved?.bars) ? saved.bars : 1;
  let pattern = Array.isArray(saved?.hits) ? saved.hits.filter(hit => drumSounds.has(hit?.sound) &&
    Number.isInteger(hit.step) && hit.step >= 0 && hit.step < Number(bars.value) * 16).slice(0, 2048) : [];
  const settings = load('drum-pads', []);
  let keyboard = Array.isArray(saved?.keyboard) ? saved.keyboard.filter(note => note && Number.isFinite(note.step) &&
    Number.isFinite(note.length) && note.step >= 0 && note.length > 0 && note.step + note.length <= Number(bars.value) * 16 &&
    Number.isInteger(note.pitch) && note.pitch >= 0 && note.pitch <= 127 && instruments.has(note.instrument)).slice(0, 2048) : [];
  const hits = new Set();
  const pads = [];
  let transport;
  let starting = false;
  let revision = 0;
  let layer;
  const keyboardHeld = new Map();

  function render(message) {
    const summary = `${message} · ${pattern.length} hits · ${keyboard.length} piano notes`;
    find('status').textContent = summary;
    if (piano) {
      piano.status.textContent = summary;
      piano.record.disabled = starting || transport?.mode === 'record';
      piano.record.textContent = layer ? 'Finish piano layer' : 'Record piano layer';
      piano.play.disabled = starting || (!pattern.length && !keyboard.length) || transport?.mode === 'loop' || transport?.mode === 'record';
      piano.stop.disabled = !starting && !transport;
      piano.clear.disabled = starting || !keyboard.length || Boolean(layer);
    }
    record.disabled = starting || transport?.mode === 'record';
    play.disabled = starting || (!pattern.length && !keyboard.length) || transport?.mode === 'record' || transport?.mode === 'loop';
    stop.disabled = !starting && !transport;
    clear.disabled = starting || !pattern.length || transport?.mode === 'record';
    bars.disabled = starting || Boolean(transport);
    tempo.disabled = starting || Boolean(layer) || transport?.mode === 'record';
  }

  function remember() { save('drum-pattern', { bars: Number(bars.value), hits: pattern, keyboard }); }

  function end() {
    finishLayer();
    revision++;
    starting = false;
    if (transport?.mode === 'record') remember();
    clearInterval(transport?.timer);
    transport = undefined;
    for (const voice of hits) audio.cancel(voice);
    hits.clear();
    render('Ready');
  }

  function trackVoice(voice) {
    if (!voice) return;
    hits.add(voice);
    voice.onended = () => hits.delete(voice);
  }

  function sound(name, at, accent) {
    trackVoice(audio.hit(name, at, accent));
  }

  async function start(mode, recordLayer = false) {
    if (starting || !tempo.reportValidity()) return;
    const steps = Number(bars.value) * 16;
    const seconds = 15 / Number(tempo.value);
    end();
    starting = true;
    const requested = revision;
    render('Starting audio');
    try { await audio.enable(); }
    catch {
      if (requested === revision) {
        starting = false;
        render('Audio unavailable');
      }
      return;
    }
    if (requested !== revision) return;
    starting = false;
    if (mode === 'click' && !metronome.checked) { render('Ready'); return; }
    if (mode === 'record') pattern = [];
    const origin = audio.time + (mode === 'record' ? 0 : .04);
    let count = 0;
    const schedule = () => {
      const now = audio.time;
      if (layer && now >= layer.end) finishLayer();
      if (layer && !layer.started && now >= layer.from) {
        layer.started = true;
        render('Recording piano layer');
      }
      if (mode === 'record' && now >= origin + steps * seconds) {
        end();
        render('Recording saved');
        return;
      }
      count = Math.max(count, Math.ceil((now - .08 - origin) / seconds));
      while (origin + count * seconds <= now + .09 && (mode !== 'record' || count < steps)) {
        const at = origin + count * seconds;
        if (layer && at >= layer.end - .000001) break;
        const step = count++ % steps;
        if (metronome.checked && step % 4 === 0) sound('click', Math.max(at, now), step === 0 || step % 16 === 0);
        if (mode === 'loop') for (const hit of pattern) if (hit.step === step) sound(hit.sound, Math.max(at, now));
        if (mode === 'loop') for (const note of keyboard) {
          if (Math.floor(note.step) !== step) continue;
          const begin = at + (note.step - step) * seconds;
          const end = begin + note.length * seconds;
          if (end > now) trackVoice(audio.schedule(note.pitch, Math.max(now, begin), end, instruments.get(note.instrument)));
        }
      }
    };
    transport = { mode, origin, steps, seconds, timer: setInterval(schedule, 20) };
    render({ record: 'Recording', loop: 'Looping', click: 'Metronome on' }[mode]);
    if (recordLayer) armLayer(origin);
    schedule();
  }

  function armLayer(from) {
    layer = { from, end: from + transport.steps * transport.seconds, notes: [] };
    render('Piano layer armed · starts on the next loop');
  }

  function pianoDown(press) {
    if (!layer || keyboard.length + layer.notes.length + keyboardHeld.size >= 2048) return;
    const time = audio.time;
    if (time < layer.from || time >= layer.end) return;
    keyboardHeld.set(press.id, { time, pitch: press.midi, instrument: press.instrument });
    render('Recording piano layer');
  }

  function pianoUp(id, time = audio.time) {
    const press = keyboardHeld.get(id);
    if (!press || !layer) return;
    keyboardHeld.delete(id);
    const step = (press.time - layer.from) / transport.seconds;
    const length = Math.min(transport.steps - step, Math.max(.03, (Math.min(time, layer.end) - press.time) / transport.seconds));
    if (length > 0) layer.notes.push({ step, length, pitch: press.pitch, instrument: press.instrument });
  }

  function closePianoNotes() {
    for (const id of keyboardHeld.keys()) pianoUp(id);
  }

  function finishLayer() {
    if (!layer) return;
    closePianoNotes();
    keyboard.push(...layer.notes);
    layer = undefined;
    remember();
    render('Looping · piano layer saved');
  }

  function strike(index) {
    const pad = pads[index];
    const name = pad.select.value;
    pad.button.classList.add('pad-hit');
    clearTimeout(pad.timer);
    pad.timer = setTimeout(() => pad.button.classList.remove('pad-hit'), 110);
    const recording = transport?.mode === 'record' ? transport : undefined;
    if (recording && pattern.length < 2048) {
      const step = Math.max(0, Math.min(recording.steps - 1, Math.round((audio.time - recording.origin) / recording.seconds)));
      pattern.push({ step, sound: name });
      render('Recording');
    }
    if (audio.running) sound(name);
    else {
      const requested = revision;
      audio.enable().then(() => { if (requested === revision) sound(name); }).catch(() => render('Audio unavailable'));
    }
  }

  for (const [index, note] of notes.entries()) {
    const tile = document.createElement('div');
    const button = document.createElement('button');
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Sound for pad ${index + 1}`);
    for (const [id, name] of drumSounds) select.add(new Option(name, id));
    select.value = drumSounds.has(settings?.[index]) ? settings[index] : drumKits.get('acoustic').sounds[index];
    function label() { button.textContent = `${drumSounds.get(select.value)} · ${shortcuts[index]}`; }
    label();
    button.type = 'button';
    button.title = `ESP32 ${note}`;
    button.addEventListener('pointerdown', event => { if (event.button === 0) strike(index); });
    button.addEventListener('click', event => { if (event.detail === 0) strike(index); });
    select.addEventListener('change', () => { label(); rememberKit(); });
    tile.append(button, select);
    grid.append(tile);
    pads.push({ button, select, label });
  }

  function identifyKit() {
    for (const [id, { sounds }] of drumKits) if (pads.every((pad, index) => pad.select.value === sounds[index])) return id;
    return 'custom';
  }

  function rememberKit() {
    kit.value = identifyKit();
    save('drum-pads', pads.map(pad => pad.select.value));
  }

  kit.replaceChildren();
  for (const [id, item] of drumKits) kit.add(new Option(item.name, id));
  const custom = new Option('Custom pads', 'custom');
  custom.disabled = true;
  kit.add(custom);
  kit.value = identifyKit();
  kit.addEventListener('change', () => {
    const selected = drumKits.get(kit.value);
    if (!selected) return;
    for (const [index, pad] of pads.entries()) {
      pad.select.value = selected.sounds[index];
      pad.label();
    }
    rememberKit();
  });

  record.addEventListener('click', () => start('record'));
  play.addEventListener('click', () => start('loop'));
  stop.addEventListener('click', () => { end(); metronome.checked = false; });
  metronome.addEventListener('change', () => {
    if (!transport && metronome.checked) start('click');
    else if (transport?.mode === 'click' && !metronome.checked) end();
  });
  tempo.addEventListener('change', () => { if (transport && transport.mode !== 'record') start(transport.mode); });
  bars.addEventListener('change', () => {
    pattern = pattern.filter(hit => hit.step < Number(bars.value) * 16);
    keyboard = keyboard.filter(note => note.step < Number(bars.value) * 16).map(note =>
      ({ ...note, length: Math.min(note.length, Number(bars.value) * 16 - note.step) }));
    remember();
    render('Ready');
  });
  clear.addEventListener('click', () => { end(); pattern = []; remember(); render('Pattern cleared'); });
  if (piano) {
    piano.record.addEventListener('click', () => {
      if (layer) { finishLayer(); return; }
      if (transport?.mode !== 'loop') { start('loop', true); return; }
      const span = transport.steps * transport.seconds;
      const cycle = Math.max(0, Math.ceil((audio.time - transport.origin) / span));
      armLayer(transport.origin + cycle * span);
    });
    piano.play.addEventListener('click', () => start('loop'));
    piano.stop.addEventListener('click', () => stop.click());
    piano.clear.addEventListener('click', () => { end(); keyboard = []; remember(); render('Piano layer cleared'); });
  }
  render('Ready');

  return { pianoDown, pianoUp(id) { if (keyboardHeld.has(id)) pianoUp(id); }, closePianoNotes,
    hit(note) { const index = notes.indexOf(note); if (index !== -1) strike(index); }, stop() { end(); metronome.checked = false; } };
}
