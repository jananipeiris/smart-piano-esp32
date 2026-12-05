import { instruments } from './instruments.js';
import { pitchName } from './song-sequence.js';
import { createRecorder, normalizeRecording, recordingSequence, MAX_DURATION } from './recording.js';
import { openRecordingLibrary } from './recording-storage.js';
import { drawPianoRoll } from './piano-roll.js';
import { exportRecordingMidi } from './midi-export.js';

export function setupRecordings({ enable, play, pause, stop, publish }) {
  const get = name => document.getElementById('recording-' + name);
  const recorder = createRecorder();
  const storage = openRecordingLibrary();
  const list = get('list');
  const title = get('title');
  const shift = get('shift');
  const selector = get('note');
  const editor = get('edit');
  const report = message => {
    get('status').textContent = get('quick-status').textContent = message;
    get('quick-status').hidden = get('quick').hidden || !message;
  };
  const fail = error => report(error.message || 'Recording operation failed.');
  let saved = [];
  let draft;
  let activeId;
  let dirty = false;
  let transport = 'idle';
  let position = 0;
  let busy = false;
  let arming;
  let playingSequence;

  for (let value = -24; value <= 24; value++) shift.add(new Option(value > 0 ? `+${value}` : value, value));
  for (const [id, instrument] of instruments) get('instrument').add(new Option(instrument.name, id));

  async function refresh() {
    saved = await storage('readonly', store => store.getAll());
    saved.sort((a, b) => a.title.localeCompare(b.title));
    list.replaceChildren(new Option('Choose a recording', ''), ...saved.map(item => new Option(item.title, item.id)));
    list.value = activeId ?? '';
    actions();
  }

  function projected() {
    return recordingSequence(draft, Number(shift.value));
  }

  function actions() {
    const recording = Boolean(recorder.session);
    const hasNotes = Boolean(draft?.notes.length);
    const unavailable = busy || arming || recording || transport !== 'idle';
    get('record').disabled = unavailable;
    get('stop').disabled = !arming && !recording && transport === 'idle';
    get('quick').disabled = busy || transport !== 'idle';
    get('quick').textContent = arming ? 'Cancel recording' : recording ? 'Stop recording' : 'Record';
    get('play').disabled = busy || arming || recording || (!hasNotes && !list.value);
    get('play').textContent = { idle: 'Play', playing: 'Pause', paused: 'Resume' }[transport];
    get('toolbar').dataset.recording = String(recording);
    get('toolbar').setAttribute('aria-busy', String(busy));
    get('save').disabled = unavailable || !draft;
    get('rename').disabled = unavailable || !activeId;
    get('delete').disabled = unavailable || !activeId;
    get('load').disabled = unavailable || !list.value;
    get('file').disabled = unavailable;
    title.disabled = unavailable;
    list.disabled = unavailable;
    get('export-json').disabled = unavailable || !hasNotes;
    get('export-midi').disabled = unavailable || !hasNotes;
    get('save-song').disabled = unavailable || !hasNotes;
    editor.disabled = unavailable || !hasNotes;
    shift.disabled = unavailable || !hasNotes;
    get('speed').disabled = unavailable;
  }

  function renderPreview() {
    const canvas = get('roll');
    canvas.hidden = !draft?.notes.length;
    if (!canvas.hidden) drawPianoRoll(canvas, projected());
    const value = Number(shift.value);
    get('summary').textContent = draft ? `${draft.notes.length} notes · ${(draft.durationMs / 1000).toFixed(2)} s` +
      (value ? ` · Preview shifted ${value > 0 ? '+' : ''}${value} semitones. Original recording unchanged.` : '') : '';
  }

  function renderEditor(index = 0) {
    const notes = draft?.notes ?? [];
    selector.replaceChildren(...notes.map((note, index) => new Option(
      `${index + 1}. ${pitchName(note.pitch)} · ${(note.startMs / 1000).toFixed(3)} s`, index)));
    selector.value = String(Math.min(index, notes.length - 1));
    showNote();
    const previousShift = Number(shift.value);
    for (const option of shift.options) option.disabled = notes.some(note => note.pitch + Number(option.value) < 0 || note.pitch + Number(option.value) > 127);
    if (shift.options[previousShift + 24]?.disabled) shift.value = '0';
    renderPreview();
    actions();
  }

  function showNote() {
    const note = selector.value === '' ? undefined : draft?.notes[Number(selector.value)];
    if (!note) return;
    get('pitch').value = note.pitch;
    get('start').value = note.startMs;
    get('end').value = note.endMs;
    get('velocity').value = note.velocity;
    get('instrument').value = note.instrument;
  }

  function show(recording, id, changed = false) {
    draft = recording;
    activeId = id;
    dirty = changed;
    title.value = recording?.title ?? '';
    list.value = id ?? '';
    shift.value = '0';
    renderEditor();
  }

  function allowReplace() { return !dirty || confirm('Discard the unsaved changes to this recording?'); }

  function named() { return normalizeRecording({ ...draft, title: title.value.trim() }); }

  function finish(message = 'Recording stopped. Save to keep this take.') {
    const captured = recorder.stop();
    if (!captured) return;
    if (captured.notes.length) {
      show(captured, undefined, true);
      report(message);
      return true;
    } else {
      actions();
      report('No notes were recorded.');
    }
  }

  function resetPlayback() {
    transport = 'idle';
    position = 0;
    playingSequence = undefined;
    actions();
    report('Playback stopped.');
  }

  function download(data, extension, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = (title.value.trim() || 'Recording').replace(/[<>:"/\\|?*]/g, '_') + extension;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function write(action) {
    busy = true;
    actions();
    report('Working…');
    try { await action(); }
    catch (error) { fail(error); }
    finally { busy = false; actions(); }
  }

  list.addEventListener('change', actions);
  title.addEventListener('input', () => { if (draft) dirty = true; });
  selector.addEventListener('change', showNote);
  shift.addEventListener('change', renderPreview);
  async function startTake() {
    if (!allowReplace()) return;
    const pending = {};
    arming = pending;
    actions();
    report('Starting audio…');
    try {
      await enable();
      if (arming !== pending) return;
      arming = undefined;
      recorder.start();
      actions();
      report('Recording live piano input.');
    } catch (error) {
      if (arming !== pending) return;
      arming = undefined;
      actions();
      fail(error);
    }
  }
  function cancelStart() {
    arming = undefined;
    actions();
    report('Recording cancelled.');
  }
  get('record').addEventListener('click', startTake);
  get('quick').addEventListener('click', () => {
    if (arming) cancelStart();
    else if (recorder.session) { if (finish()) location.hash = 'recordings'; }
    else startTake();
  });
  get('stop').addEventListener('click', () => {
    if (arming) cancelStart();
    else if (recorder.session) finish();
    else if (transport === 'paused') resetPlayback();
    else stop();
  });
  get('play').addEventListener('click', () => {
    if (transport === 'playing') {
      position = pause();
      transport = 'paused';
      actions();
      report(`Paused at ${(position / 1000).toFixed(2)} s.`);
      return;
    }
    if (transport !== 'paused') {
      try {
        const selected = list.value && list.value !== activeId ? saved.find(item => item.id === list.value) : undefined;
        playingSequence = selected ? recordingSequence(normalizeRecording(selected)) : projected();
      } catch (error) { fail(error); return; }
    }
    transport = 'playing';
    actions();
    report('Playing recording.');
    play(playingSequence, resetPlayback, Number(get('speed').value), position).catch(fail);
  });
  get('load').addEventListener('click', () => {
    const selected = saved.find(item => item.id === list.value);
    if (!selected || !allowReplace()) return;
    try { show(normalizeRecording(selected), selected.id); report('Recording loaded.'); }
    catch (error) { fail(error); }
  });
  get('save').addEventListener('click', () => write(async () => {
    const item = { ...named(), id: activeId ?? crypto.randomUUID() };
    await storage('readwrite', store => store.put(item));
    show(normalizeRecording(item), item.id);
    await refresh();
    report('Recording saved.');
  }));
  get('rename').addEventListener('click', () => write(async () => {
    const name = title.value.trim();
    if (!name) throw new Error('Enter a recording name first.');
    const prior = await storage('readonly', store => store.get(activeId));
    if (!prior) throw new Error('This saved recording is no longer available.');
    await storage('readwrite', store => store.put({ ...prior, title: name }));
    draft.title = name;
    dirty = JSON.stringify(draft.notes) !== JSON.stringify(prior.notes) || draft.durationMs !== prior.durationMs;
    await refresh();
    report('Saved recording renamed.');
  }));
  get('delete').addEventListener('click', () => {
    if (!confirm('Delete this saved recording?')) return;
    write(async () => {
      await storage('readwrite', store => store.delete(activeId));
      show(undefined);
      await refresh();
      report('Recording deleted.');
    });
  });
  get('file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !allowReplace()) return;
    await write(async () => {
      if (file.size > 4 * 1024 * 1024) throw new Error('Choose a recording JSON file under 4 MB.');
      show(normalizeRecording(JSON.parse(await file.text())), undefined, true);
      report('JSON recording loaded. Save it to keep it here.');
    });
  });
  get('export-json').addEventListener('click', () => {
    try { download(JSON.stringify(named(), null, 2), '.json', 'application/json'); }
    catch (error) { fail(error); }
  });
  get('export-midi').addEventListener('click', () => {
    try { download(exportRecordingMidi(named()), '.mid', 'audio/midi'); }
    catch (error) { fail(error); }
  });
  get('save-song').addEventListener('click', () => write(async () => {
    await publish(named().title, projected());
    report('Saved a new copy in Song Library.');
  }));
  get('apply').addEventListener('click', () => {
    try {
      const index = Number(selector.value);
      const endMs = get('end').valueAsNumber;
      const notes = [...draft.notes];
      notes[index] = { pitch: get('pitch').valueAsNumber, startMs: get('start').valueAsNumber, endMs,
        velocity: get('velocity').valueAsNumber, instrument: get('instrument').value };
      draft = normalizeRecording({ ...draft, durationMs: Math.max(draft.durationMs, endMs), notes });
      dirty = true;
      renderEditor(index);
      report('Note updated. Save to keep your edits.');
    } catch (error) { fail(error); }
  });
  get('remove').addEventListener('click', () => {
    const index = Number(selector.value);
    draft.notes.splice(index, 1);
    dirty = true;
    renderEditor(index);
    report('Note removed.');
  });

  get('end').max = MAX_DURATION;
  show(undefined);
  refresh().catch(fail);
  return { recorder, finish, leave() {
    if (arming) cancelStart();
    finish();
    if (transport === 'paused') resetPlayback();
  } };
}
