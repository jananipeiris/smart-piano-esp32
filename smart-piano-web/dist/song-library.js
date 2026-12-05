import { parseMidi, midiTrackSequence } from './midi-import.js';
import { fitSong, parsePastedSong, parseTimedEdits, pitchName, transposeSequence } from './song-sequence.js';
import { openSongLibrary, songOperation, clearSongPractice } from './song-storage.js';
import { drawPianoRoll } from './piano-roll.js';
import { practiceSections } from './practice-sections.js';
import { exportSong, importSong } from './song-backup.js';

export function setupSongLibrary(section, { learn, play, stop, reportPractice }) {
  const get = name => section.querySelector('#song-' + name);
  const waitingMessage = 'Close other Studio tabs so the library can finish upgrading.';
  const database = openSongLibrary(() => report(waitingMessage));
  const saved = get('saved');
  const search = get('search');
  const editor = get('editor');
  const trackPicker = get('tracks');
  const channels = get('channel');
  const title = get('title');
  const timeline = get('timeline');
  const shifts = get('shift');
  let songs = [];
  let current;
  let midi;
  let importRequest = 0;
  let busy = false;
  let playing = false;
  let sections = [];
  let suggestedSection;

  function fittingShift(sequence) {
    const { shifts } = fitSong(sequence);
    if (shifts.includes(0)) return 0;
    const nearest = values => values.reduce((best, value) => best === undefined || Math.abs(value) < Math.abs(best) ? value : best, undefined);
    return nearest(shifts.filter(value => value % 12 === 0)) ?? nearest(shifts);
  }

  const read = (store, action) => songOperation(database, store, 'readonly', tx => action(tx.objectStore(store)));
  const report = message => { get('message').textContent = message; };
  const fail = error => report(error.message || 'The Song Library operation failed.');
  function renderSaved() {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = songs.filter(song => song.title.toLocaleLowerCase().includes(query));
    saved.replaceChildren(new Option('Choose a saved song', ''), ...matches.map(song => new Option(song.title, song.id)));
    saved.value = current?.id ?? '';
    if (!saved.value) saved.selectedIndex = 0;
    get('search-status').textContent = query ? `${matches.length} matching ${matches.length === 1 ? 'song' : 'songs'}` :
      songs.length ? '' : 'No saved songs yet.';
    get('play-saved').disabled = playing || !saved.value;
  }

  async function refresh() {
    songs = await read('songs', store => store.getAll());
    songs.sort((a, b) => a.title.localeCompare(b.title));
    renderSaved();
    if (get('message').textContent === waitingMessage) report('Song Library is ready.');
    updateDashboard();
  }

  function updateDashboard() {
    Promise.all(['scores', 'practice'].map(name => read(name, store => store.getAll())))
      .then(([scores, practice]) => reportPractice(songs.length, scores.length, practice.filter(item => item.correct > 0).length))
      .catch(fail);
  }

  refresh().catch(fail);
  search.addEventListener('input', renderSaved);

  function renderScore() {
    const draft = current;
    get('score').textContent = '';
    if (!draft?.id || draft.edited) return;
    read('scores', store => store.get(draft.id)).then(score => {
      if (current !== draft || draft.edited || !score || score.revision !== draft.revision) return;
      const rhythm = score.timingAttempts ? ` · ${score.rhythmAccuracy}% on time` : '';
      get('score').textContent = `Last score: ${score.completion}% complete · ${score.accuracy}% accuracy · ${score.mistakes} mistakes${rhythm}.`;
    }).catch(fail);
  }

  function updateActions() {
    const dirty = current && (timeline.value !== current.editorText || get('length').valueAsNumber !== current.sequence.durationMs);
    const selection = current && practiceSelection();
    const outside = selection && fitSong(selection.sequence, selection.shift).outside.length;
    get('apply').disabled = busy || !dirty;
    get('save').disabled = busy || !current || dirty;
    get('export').disabled = busy || !current || dirty;
    get('delete').disabled = busy || !current?.id;
    get('learn').disabled = busy || !current || dirty || current.sequence.percussion || Boolean(outside);
    get('start-section').disabled = busy || Boolean(dirty);
    get('play').disabled = busy || !current || dirty || playing;
    get('play-saved').disabled = busy || playing || !saved.value;
    get('stop').disabled = !playing;
  }

  function practiceSelection() {
    const index = get('section').value;
    return index === '' || !sections[Number(index)]
      ? { sequence: current.sequence, shift: current.shift, key: 'full' }
      : { sequence: sections[Number(index)].sequence, shift: Number(get('section-shift').value), key: index };
  }

  function showPracticeShift() {
    const { sequence, shift, key } = practiceSelection();
    const sectionShift = get('section-shift');
    const { shifts: options } = fitSong(sequence);
    sectionShift.replaceChildren(new Option('Original pitches', '0'), ...options.filter(Boolean).map(value =>
      new Option(`${value > 0 ? '+' : ''}${value} semitones`, value)));
    sectionShift.value = String(key === 'full' || !options.includes(shift) ? 0 : shift);
    sectionShift.disabled = key === 'full' || !options.length || current.sequence.percussion;
    reportPracticeRange();
  }

  function reportPracticeRange() {
    const { sequence, shift, key } = practiceSelection();
    const { outside } = fitSong(sequence, shift);
    const shortcut = get('start-section');
    shortcut.hidden = !outside.length || !suggestedSection || current.sequence.percussion;
    if (!shortcut.hidden) {
      const { index, shift } = suggestedSection;
      const offset = shift > 0 ? '+' + shift : shift;
      shortcut.textContent = `Start section ${index + 1} · ${shift ? offset + ' semitones' : 'original pitches'}`;
    }
    get('practice-range').textContent = current.sequence.percussion ? 'Percussion is available for preview.' :
      outside.length ? `Practice pitches outside C4–C5: ${outside.join(', ')}. ${key === 'full' && sections.length ? 'Choose a section to set its shift.' : 'Choose a fitting shift or edit the pitches.'}` :
      'Practice pitches fit the physical keys.';
    updateActions();
  }

  function renderDraft() {
    editor.hidden = !current;
    if (!current) return;
    const effective = transposeSequence(current.sequence, current.shift);
    const { outside, shifts: choices } = fitSong(current.sequence, current.shift);
    if (current.sequence.percussion) {
      get('range').textContent = 'General MIDI percussion · channel 10.';
    } else if (outside.length) {
      get('range').textContent = `Outside C4–C5: ${outside.join(', ')}. ` +
        (choices.length ? 'Choose a pitch shift to enable learning.' : 'The range is wider than one octave. Choose a practice section or edit the notes.');
    } else {
      get('range').textContent = 'All notes fit the 13-key piano.';
    }
    shifts.replaceChildren(new Option('Original pitches', '0'), ...choices.filter(Boolean).map(offset => {
      const amount = offset > 0 ? '+' + offset : String(offset);
      const label = offset % 12 === 0 ? `${amount} semitones (octave shift)` : `${amount} semitones`;
      return new Option(label, offset);
    }));
    shifts.value = String(current.shift);
    shifts.disabled = Boolean(current.sequence.percussion);
    const tempos = current.tempos.map(({ bpm }) => `${Number(bpm.toFixed(2))} BPM`);
    const tempo = tempos.length ? ` · Source tempo ${tempos[0]}${tempos.length > 1 ? ` + ${tempos.length - 1} tempo changes` : ''}` : ' · SMPTE timing';
    get('summary').textContent = `${effective.notes.length} notes · ${effective.rests.length} rests · ${(effective.durationMs / 1000).toFixed(1)}s${tempo}`;
    drawPianoRoll(get('roll'), effective);
    showPracticeShift();
    renderScore();
  }

  function show(song) {
    stop();
    current = song;
    saved.value = song?.id ?? '';
    if (song) {
      sections = song.sequence.percussion ? [] : practiceSections(song.sequence);
      suggestedSection = undefined;
      for (const [index, section] of sections.entries()) {
        const shift = fittingShift(section.sequence);
        if (shift !== undefined) { suggestedSection = { index, shift }; break; }
      }
      get('section').replaceChildren(new Option('Whole song', ''), ...sections.map((item, index) =>
        new Option(`Section ${index + 1} · ${item.label}`, index)));
      title.value = song.title;
      get('length').value = String(song.sequence.durationMs);
      timeline.value = song.editorText = song.sequence.notes.map(note =>
        `${pitchName(note.pitch)}, ${note.startMs}, ${note.durationMs}`).join('\n');
    }
    renderDraft();
  }

  saved.addEventListener('change', () => {
    const song = songs.find(item => item.id === saved.value);
    show(song && structuredClone(song));
    report('');
  });
  get('backup-file').addEventListener('change', async event => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a song backup under 8 MB.');
      show(importSong(await file.text()));
      report('Backup loaded. Click Save song to add a new copy.');
    } catch (error) { fail(error); }
  });
  get('export').addEventListener('click', () => {
    const name = title.value.trim() || current.title;
    const url = URL.createObjectURL(new Blob([exportSong({ ...current, title: name })], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name.replace(/[<>:"/\\|?*]/g, '_') + '.song.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  get('start-section').addEventListener('click', () => {
    if (!suggestedSection) return;
    get('section').value = String(suggestedSection.index);
    showPracticeShift();
    get('section-shift').value = String(suggestedSection.shift);
    reportPracticeRange();
    get('learn').click();
  });

  get('paste').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const bpm = get('bpm').valueAsNumber;
      const sequence = parsePastedSong(get('notes').value, bpm);
      show({ title: 'Untitled song', sequence, shift: 0, tempos: [{ atMs: 0, bpm }], source: { type: 'text' } });
      report('Pasted sequence loaded. Save it to keep it in the library.');
    } catch (error) { fail(error); }
  });

  get('file').addEventListener('change', async event => {
    const request = ++importRequest;
    const [file] = event.target.files;
    midi = undefined;
    trackPicker.replaceChildren();
    channels.replaceChildren();
    get('track-controls').hidden = true;
    if (!file) return;
    report('Reading MIDI file…');
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a MIDI file no larger than 8 MB.');
      const data = await file.arrayBuffer();
      if (request !== importRequest) return;
      midi = { ...parseMidi(data), filename: file.name };
      const options = midi.tracks.map((track, index) => {
        const name = track.name ? ` · ${track.name}` : '';
        const percussion = track.notes.some(note => note.channel === 9) ? ' · percussion' : '';
        const option = new Option(`Track ${index + 1}${name} (${track.notes.length} notes)${percussion}`, index);
        option.disabled = !track.notes.length;
        return option;
      });
      trackPicker.replaceChildren(new Option('Choose a melody track', ''), ...options);
      get('track-controls').hidden = false;
      get('load-track').disabled = true;
      report(options.every(option => option.disabled) ? 'This MIDI file has no note tracks.' : 'Choose a track and load it to preview the melody.');
    } catch (error) { if (request === importRequest) fail(error); }
  });

  trackPicker.addEventListener('change', () => {
    const available = trackPicker.value === '' ? [] : [...new Set(midi.tracks[Number(trackPicker.value)].notes.map(note => note.channel))].sort((a, b) => a - b);
    channels.replaceChildren(...available.map(channel => new Option(`Channel ${channel + 1}${channel === 9 ? ' · percussion' : ''}`, channel)));
    if (available.filter(channel => channel !== 9).length > 1) channels.prepend(new Option('All melodic channels', 'melody'));
    if (channels.options.length) channels.selectedIndex = 0;
    get('load-track').disabled = !available.length;
  });
  get('load-track').addEventListener('click', () => {
    if (!midi || trackPicker.value === '') return;
    try {
      const index = Number(trackPicker.value);
      const track = midi.tracks[index];
      const channel = channels.value === 'melody' ? undefined : Number(channels.value);
      const imported = midiTrackSequence(midi, index, channel);
      const name = track.name || midi.filename.replace(/\.midi?$/i, '');
      show({ ...imported, title: name.slice(0, 120), shift: 0,
        source: { type: 'midi', filename: midi.filename, track: index + 1, channel } });
      report(`Loaded track ${index + 1}. Original pitches are selected.`);
    } catch (error) { fail(error); }
  });

  shifts.addEventListener('change', () => {
    stop();
    current.shift = Number(shifts.value);
    current.edited = true;
    renderDraft();
  });
  get('section').addEventListener('change', () => { get('section-shift').value = '0'; showPracticeShift(); });
  get('section-shift').addEventListener('change', reportPracticeRange);
  timeline.addEventListener('input', updateActions);
  get('length').addEventListener('input', updateActions);
  get('apply').addEventListener('click', () => {
    try {
      const length = get('length').valueAsNumber;
      if (!Number.isFinite(length) || length < 0) throw new Error('Enter a nonnegative timeline length in milliseconds.');
      const sequence = parseTimedEdits(timeline.value, length);
      if (current.sequence.percussion) sequence.percussion = true;
      const previousShift = current.shift;
      const shift = fitSong(sequence).shifts.includes(previousShift) ? previousShift : 0;
      show({ ...current, sequence, shift, edited: true });
      report(shift !== previousShift
        ? 'Edits applied. The previous shift no longer fits, so original pitches are selected.'
        : 'Edits applied.');
    } catch (error) { fail(error); }
  });

  get('save').addEventListener('click', async () => {
    const name = title.value.trim();
    if (!name) { report('Enter a song title before saving.'); title.focus(); return; }
    const draft = current;
    const { editorText, edited, ...record } = draft;
    const song = { ...record, title: name, id: draft.id ?? crypto.randomUUID(),
      revision: !draft.id || edited ? crypto.randomUUID() : draft.revision };
    busy = true;
    updateActions();
    try {
      await songOperation(database, ['songs', 'scores', 'practice'], 'readwrite', tx => {
        tx.objectStore('songs').put(song);
        if (edited) {
          tx.objectStore('scores').delete(song.id);
          clearSongPractice(tx, song.id);
        }
      });
      if (current === draft) show(song);
      await refresh();
      report(`Saved ${song.title}.`);
    } catch (error) { fail(error); }
    finally { busy = false; updateActions(); }
  });

  get('delete').addEventListener('click', async () => {
    const draft = current;
    if (!draft?.id || !confirm(`Delete "${draft.title}" from this browser?`)) return;
    busy = true;
    updateActions();
    try {
      await songOperation(database, ['songs', 'scores', 'practice'], 'readwrite', tx => {
        tx.objectStore('songs').delete(draft.id);
        tx.objectStore('scores').delete(draft.id);
        clearSongPractice(tx, draft.id);
      });
      if (current === draft) show(undefined);
      await refresh();
      report('Song deleted.');
    } catch (error) { fail(error); }
    finally { busy = false; updateActions(); }
  });

  get('learn').addEventListener('click', async () => {
    const draft = current;
    const { id, revision, edited } = draft;
    const selection = practiceSelection();
    const mode = get('practice-mode').value;
    const key = JSON.stringify([id, selection.key, selection.shift, mode]);
    const name = (title.value.trim() || draft.title) + (selection.key === 'full' ? '' : ` · Section ${Number(selection.key) + 1}`);
    const canSave = Boolean(id && !edited);
    stop();
    let checkpoint;
    if (canSave && get('resume').checked) {
      busy = true;
      updateActions();
      try { checkpoint = await read('practice', store => store.get(key)); }
      catch (error) { fail(error); }
      finally { busy = false; updateActions(); }
    }
    if (current !== draft || section.hidden) return;
    learn(transposeSequence(selection.sequence, selection.shift), name, {
      mode,
      checkpoint: checkpoint?.revision === revision ? checkpoint : undefined,
      async onProgress(score) {
        if (!canSave) return;
        try {
          await songOperation(database, ['songs', 'scores', 'practice'], 'readwrite', tx => {
            const request = tx.objectStore('songs').get(id);
            request.onsuccess = () => {
              if (request.result?.revision !== revision) return;
              if (score.completion === 100) {
                tx.objectStore('scores').put({ ...score, id, revision });
                tx.objectStore('practice').delete(key);
              } else tx.objectStore('practice').put({ ...score, key, id, revision });
            };
          });
          if (score.completion === 100) renderScore();
          updateDashboard();
        } catch (error) { fail(error); }
      }
    });
  });

  function startPlayback(song) {
    if (!song) return;
    playing = true;
    updateActions();
    play(transposeSequence(song.sequence, song.shift), () => {
      playing = false;
      updateActions();
    }).catch(fail);
  }
  get('play').addEventListener('click', () => startPlayback(current));
  get('play-saved').addEventListener('click', () => startPlayback(songs.find(song => song.id === saved.value)));
  get('stop').addEventListener('click', stop);
  return {
    async saveSong(title, sequence, type = 'recording') {
      const song = { id: crypto.randomUUID(), revision: crypto.randomUUID(), title, sequence, shift: 0,
        tempos: [{ atMs: 0, bpm: type === 'text' ? 120 : 60 }], source: { type } };
      await songOperation(database, 'songs', 'readwrite', tx => tx.objectStore('songs').put(song));
      await refresh();
    }
  };
}
