import { notes, shortcuts, keyMidi, frequencyForMidi } from './notes.js';
import { setupWebSerial } from './web-serial.js';
import { createAudioEngine } from './audio-engine.js';
import { inScale, scales } from './scales.js';
import { pitchName } from './song-sequence.js';
import { setupFollowTheNote } from './follow-the-note.js';
import { setupSongLibrary } from './song-library.js';
import { instruments, gmDrum } from './instruments.js';
import { setupDrumMode } from './drum-mode.js';
import { setupRecordings } from './recording-library.js';
import { createNoteEvents } from './note-events.js';

const byId = id => document.getElementById(id);
const keys = new Map();
const noteEvents = createNoteEvents({ start: startInput, stop: stopInput, trace: traceNote });
const noteDebug = byId('note-event-debug');
const noteLog = byId('note-event-lines');
const debugEntries = new Map();
const shortcutByCode = new Map();
const connect = byId('connect');
const volume = byId('volume');
const mute = byId('mute');
const lessonStatus = byId('lesson-status');
const lessonSequence = byId('lesson-sequence');

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem('smart-piano:' + key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try { localStorage.setItem('smart-piano:' + key, JSON.stringify(value)); }
  catch { /* The studio still works when storage is unavailable. */ }
}

const exercises = [
  { name: 'First five notes', notes: ['C4', 'D4', 'E4', 'F4', 'G4'] },
  { name: 'C major scale', notes: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'] },
  { name: 'Chromatic scale', notes }
];
const savedCompleted = load('completed', []);
const completed = new Set(Array.isArray(savedCompleted)
  ? savedCompleted.filter(index => Number.isInteger(index) && index >= 0 && index < exercises.length) : []);
const savedActivity = load('activity', []);
const activity = Array.isArray(savedActivity) ? savedActivity.filter(entry => entry &&
  typeof entry.note === 'string' && typeof entry.input === 'string' && Number.isFinite(new Date(entry.at).getTime())).slice(0, 20) : [];
const timeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
let exerciseIndex = -1;
let step = 0;
let activitySave;
let muted = load('muted', false);
const audio = createAudioEngine();
let octaveShift = 0;
let transpose = 0;
let songKeyMapping;
let useWrittenPitch = false;
let pageName = 'studio';
let songPlayback;
let playbackPitches = [];
let previewRevision = 0;
const previewVoices = new Set();

function renderTheme(theme) {
  document.documentElement.dataset.theme = theme;
  byId('app').classList.toggle('theme-light', theme === 'light');
  byId('theme').textContent = theme === 'light' ? 'Dark mode' : 'Light mode';
  byId('settings-dark').checked = theme !== 'light';
}

renderTheme(load('theme', 'dark'));
byId('theme').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  renderTheme(theme);
  save('theme', theme);
});

const pages = {
  studio: ['Make a little', 'music.', 'A few minutes at the keys can change the whole day.'],
  lessons: ['Find your', 'rhythm.', 'Play the highlighted notes in order using any input.'],
  songs: ['Make it', 'your song.', 'Import a melody, hear it, or practice it on the ESP32.'],
  recordings: ['Keep the', 'take.', 'Record the piano and save your performance on this laptop.'],
  drums: ['Find the', 'beat.', 'Play a kit or record a loop with your piano keys.'],
  activity: ['Every note', 'counts.', 'Review the last 20 notes played on this browser.'],
  settings: ['Tune your', 'studio.', 'Adjust laptop audio and check the USB connection.']
};
const pageLabels = { studio: 'Free Play', lessons: 'Learning Mode', songs: 'Song Library', recordings: 'Recording Studio',
  drums: 'Drum Studio', activity: 'Student Progress', settings: 'Settings and Diagnostics' };

function setNavigation(open) {
  byId('sidebar').hidden = !open;
  byId('sidebar').classList.toggle('sidebar-open', open);
  byId('nav-scrim').hidden = !open;
  document.querySelector('main').inert = open;
  byId('mobile-menu').setAttribute('aria-expanded', String(open));
  byId(open ? 'close-menu' : 'mobile-menu').focus();
}

byId('mobile-menu').addEventListener('click', () => setNavigation(true));
byId('close-menu').addEventListener('click', () => setNavigation(false));
byId('nav-scrim').addEventListener('click', () => setNavigation(false));
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !byId('sidebar').hidden) setNavigation(false);
});
document.querySelectorAll('.sidebar a').forEach(link => {
  link.addEventListener('click', () => setNavigation(false));
});

function renderPage() {
  const hash = location.hash.slice(1);
  const page = Object.hasOwn(pages, hash) ? hash : 'studio';
  for (const name of Object.keys(pages)) {
    byId(name).hidden = name !== page;
    for (const link of document.querySelectorAll('nav a[href="#' + name + '"]')) {
      if (name === page) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  const [title, accent, description] = pages[page];
  const titleAccent = document.createElement('span');
  titleAccent.textContent = accent;
  byId('page-title').replaceChildren(title, document.createElement('br'), titleAccent);
  byId('page-name').textContent = pageLabels[page];
  byId('app').dataset.workspace = page;
  byId('page-description').textContent = description;
  const instrument = byId('instrument');
  if (page === 'songs') {
    if (instrument.parentElement !== byId('song-keyboard')) byId('song-keyboard').append(instrument);
  } else if (instrument.previousElementSibling !== byId('piano-home')) byId('piano-home').after(instrument);
  instrument.hidden = !['studio', 'lessons', 'recordings', 'songs'].includes(page);
  byId('usb-summary').hidden = page === 'studio';
  const lessonPitch = page === 'lessons';
  const wasPianoWorkspace = pageName === 'studio' || pageName === 'recordings';
  const isPianoWorkspace = page === 'studio' || page === 'recordings';
  useWrittenPitch = lessonPitch && exerciseIndex !== -1;
  if (pageName !== page && !(wasPianoWorkspace && isPianoWorkspace)) {
    releaseLiveNotes();
  }
  const loopPages = ['studio', 'drums', 'recordings'];
  if (loopPages.includes(pageName) && !loopPages.includes(page)) drumMode.stop();
  if (wasPianoWorkspace && !isPianoWorkspace) recordingLibrary.leave();
  if (pageName !== page) {
    stopSongPlayback();
    stopPreviews();
  }
  pageName = page;
  byId('live-pitch').hidden = lessonPitch || page === 'songs';
  for (const item of document.querySelectorAll('.piano-advanced')) item.hidden = lessonPitch || page === 'songs';
  byId('recording-toolbar').hidden = page !== 'recordings';
  byId('recording-quick').hidden = page !== 'studio';
  byId('piano-loop-controls').hidden = page !== 'studio';
  byId('recording-quick-status').hidden = page !== 'studio' || !byId('recording-quick-status').textContent;
  byId('recording-timeline').hidden = page !== 'recordings';
  renderPitchControls();
  if (page !== 'lessons') followLesson.pause();
  renderLesson();
  if (page === 'activity') renderActivity();
}

window.addEventListener('hashchange', renderPage);

function renderActivity() {
  byId('recent-note').textContent = activity[0] ? activity[0].note + ' played' : 'No notes yet';
  byId('activity-count').textContent = String(activity.length).padStart(2, '0');
  if (byId('activity').hidden) return;
  byId('activity-empty').hidden = activity.length > 0;
  byId('activity-list').replaceChildren(...activity.map(entry => {
    const row = document.createElement('li');
    const note = document.createElement('strong');
    const source = document.createElement('span');
    const time = document.createElement('time');
    note.textContent = entry.note;
    source.textContent = entry.input;
    time.dateTime = new Date(entry.at).toISOString();
    time.textContent = timeFormat.format(entry.at);
    row.append(note, source, time);
    return row;
  }));
}

const lessonButtons = exercises.map((exercise, index) => {
  const card = document.createElement('article');
  card.className = 'lesson-card';
  const art = document.createElement('div');
  art.className = 'lesson-art art-' + (index + 1);
  art.setAttribute('aria-hidden', 'true');
  const artNotes = document.createElement('div');
  artNotes.className = 'art-notes';
  exercise.notes.slice(0, 5).forEach((note, position) => {
    const glyph = document.createElement('i');
    glyph.textContent = note.slice(0, -1).replace('#', '♯');
    glyph.style.transform = 'translateY(' + (position % 2) * 12 + 'px) rotate(' + (position * 9 - 20) + 'deg)';
    artNotes.append(glyph);
  });
  art.append(artNotes);
  const info = document.createElement('div');
  info.className = 'lesson-info';
  const title = document.createElement('h3');
  title.textContent = exercise.name;
  info.append(title);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'lesson-start';
  button.addEventListener('click', () => {
    exerciseIndex = index;
    useWrittenPitch = true;
    releaseLiveNotes();
    renderPitchControls();
    step = 0;
    followLesson.pause();
    stopSongPlayback();
    byId('lesson-picker').open = false;
    byId('lesson-picker').querySelector('summary').focus();
    renderLesson();
  });
  card.append(art, info, button);
  byId('lesson-options').append(card);
  return button;
});

const followLesson = setupFollowTheNote(byId('follow-the-note'), {
  activate(fromSong) {
    exerciseIndex = -1;
    if (!fromSong) songKeyMapping = undefined;
    useWrittenPitch = false;
    renderPitchControls();
    byId('lesson-picker').open = false;
    const custom = byId('lesson-custom');
    if (custom.contains(document.activeElement)) byId('follow-the-note').focus();
    custom.open = false;
    renderLesson();
  },
  highlight: renderTargetKey,
  preview: previewLessonNotes,
  releaseInputs: releaseLiveNotes,
  playSong,
  stopSong: stopSongPlayback,
  saveNotes: (title, sequence) => songLibrary.saveSong(title, sequence, 'text')
});

const songLibrary = setupSongLibrary(byId('songs'), {
  learn(timeline, title, options) {
    songKeyMapping = { octave: 0, transpose: 0 };
    location.hash = 'lessons';
    renderPage();
    followLesson.startSong(timeline, title, options);
    byId('follow-the-note').focus();
  },
  play: playSong,
  stop: stopSongPlayback,
  reportPractice(songs, scores, inProgress) {
    byId('practice-songs').textContent = songs;
    byId('practice-scores').textContent = scores;
    byId('practice-resumable').textContent = inProgress;
  }
});

const recordingLibrary = setupRecordings({
  enable: audio.enable,
  play: playSong,
  pause: pauseSongPlayback,
  stop: stopSongPlayback,
  publish: songLibrary.saveSong
});

function renderTargetKey() {
  const targets = exerciseIndex === -1 ? followLesson.targets : [keyMidi.get(exercises[exerciseIndex].notes[step])];
  const low = soundingMidi(notes[0]);
  const high = soundingMidi(notes.at(-1));
  byId('follow-unreachable').hidden = !targets.some(pitch => pitch < low || pitch > high);
  const visibleTargets = [];
  for (const [note, key] of keys) {
    const target = !byId('lessons').hidden && targets.includes(soundingMidi(note));
    key.classList.toggle('key-target', target);
    if (target) visibleTargets.push(key);
  }
  const shell = byId('piano').parentElement;
  if (!visibleTargets.length || shell.scrollWidth <= shell.clientWidth) return;
  const viewport = shell.getBoundingClientRect();
  const first = visibleTargets[0].getBoundingClientRect();
  const last = visibleTargets.at(-1).getBoundingClientRect();
  if (first.left < viewport.left || last.right > viewport.right) {
    const left = first.left - viewport.left - 8;
    const right = last.right - viewport.right + 8;
    shell.scrollLeft += last.right - first.left > shell.clientWidth - 16 || left < 0 ? left : right;
  }
}

function renderLesson() {
  byId('lesson-total').textContent = completed.size;
  byId('lesson-count').textContent = String(completed.size).padStart(2, '0') + ' — 03';
  byId('lesson-progress').style.width = completed.size / exercises.length * 100 + '%';
  lessonButtons.forEach((button, index) => {
    button.textContent = completed.has(index) ? '✓' : '▷';
    button.setAttribute('aria-label', 'Start ' + exercises[index].name + (completed.has(index) ? ', completed' : ''));
    button.setAttribute('aria-pressed', String(index === exerciseIndex));
  });
  const exercise = exercises[exerciseIndex];
  renderTargetKey();
  if (!exercise) {
    lessonStatus.textContent = 'Choose an exercise to see which notes to play.';
    lessonSequence.replaceChildren();
    return;
  }
  lessonStatus.textContent = step === exercise.notes.length
    ? 'Exercise complete. Choose an exercise to play again.'
    : 'Play ' + exercise.notes[step] + ' · ' + step + ' / ' + exercise.notes.length + ' notes played';
  lessonSequence.replaceChildren(...exercise.notes.map((note, index) => {
    const item = document.createElement('li');
    item.textContent = note;
    if (index === step) item.setAttribute('aria-current', 'step');
    if (index < step) item.dataset.played = '';
    return item;
  }));
}

function recordNote(press) {
  const { note, source: input } = press;
  activity.unshift({ note, input, at: Date.now() });
  activity.length = Math.min(activity.length, 20);
  clearTimeout(activitySave);
  activitySave = setTimeout(() => save('activity', activity), 200);
  renderActivity();
  if (byId('lessons').hidden) return;
  if (exerciseIndex === -1) {
    followLesson.press(press);
    return;
  }
  const exercise = exercises[exerciseIndex];
  if (exercise.notes[step] !== note) return;
  step++;
  if (step === exercise.notes.length) {
    completed.add(exerciseIndex);
    save('completed', [...completed]);
  }
  renderLesson();
}

window.addEventListener('pagehide', () => save('activity', activity));

function renderVolume() {
  const level = Number(volume.value);
  byId('volume-value').value = level + '%';
  mute.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
  mute.setAttribute('aria-pressed', String(muted));
  mute.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
  mute.classList.toggle('sound-on', !muted);
  byId('drum-mute').textContent = muted ? 'Unmute' : 'Mute';
  byId('drum-mute').setAttribute('aria-pressed', String(muted));
  byId('drum-volume').value = volume.value;
  byId('settings-volume').value = volume.value;
  byId('settings-mute').checked = muted;
  volume.style.setProperty('--range-fill', level + '%');
  audio.setLevel(muted ? 0 : level / 100);
}

volume.value = load('volume', 80);
volume.addEventListener('input', () => {
  renderVolume();
  save('volume', Number(volume.value));
});
mute.addEventListener('click', () => {
  muted = !muted;
  renderVolume();
  save('muted', muted);
});
byId('drum-mute').addEventListener('click', () => mute.click());
for (const id of ['drum-volume', 'settings-volume']) byId(id).addEventListener('input', event => {
  volume.value = event.target.value;
  volume.dispatchEvent(new Event('input'));
});
byId('settings-mute').addEventListener('change', () => mute.click());
byId('settings-dark').addEventListener('change', () => byId('theme').click());
byId('settings-connect').addEventListener('click', () => connect.click());
byId('settings-audio').addEventListener('click', async () => {
  const status = byId('settings-audio-status');
  if (muted || !Number(volume.value)) { status.textContent = 'Unmute and raise the output level to hear the test.'; return; }
  try {
    await audio.enable();
    if (pageName !== 'settings') return;
    stopPreviews();
    addPreviewVoice(audio.startPreview(69, .39));
    status.textContent = 'Played A4 at 440 Hz. If you heard nothing, check the laptop’s output device.';
  } catch { status.textContent = 'Audio could not start. Try again in desktop Chrome or Edge.'; }
});
byId('settings-debug').addEventListener('click', () => {
  const debug = byId('usb-debug');
  debug.open = true;
  debug.querySelector('summary').focus();
});
byId('settings-stop').addEventListener('click', () => {
  stopSongPlayback();
  stopPreviews();
  drumMode.stop();
  releaseLiveNotes();
});

const drumMode = setupDrumMode(byId('drums'), audio, load, save, {
  record: byId('piano-layer-record'), play: byId('piano-loop-play'), stop: byId('piano-loop-stop'),
  clear: byId('piano-layer-clear'), status: byId('piano-loop-status')
});
const instrumentChoice = byId('instrument-choice');
const instrumentButtons = new Map();
for (const [id, { name }] of instruments) {
  instrumentChoice.add(new Option(name, id));
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = name;
  button.addEventListener('click', () => {
    instrumentChoice.value = id;
    instrumentChoice.dispatchEvent(new Event('change'));
  });
  instrumentButtons.set(id, button);
  byId('instrument-browser').append(button);
}
function renderInstrument() {
  for (const [id, button] of instrumentButtons) button.setAttribute('aria-pressed', String(id === instrumentChoice.value));
}
const savedInstrument = load('instrument', 'studio');
instrumentChoice.value = instruments.has(savedInstrument) ? savedInstrument : 'studio';
audio.setInstrument(instruments.get(instrumentChoice.value));
renderInstrument();
instrumentChoice.addEventListener('change', () => {
  stopPreviews();
  const previousRevision = audio.liveRevision;
  audio.setInstrument(instruments.get(instrumentChoice.value));
  if (audio.liveRevision !== previousRevision) {
    recordingLibrary.recorder.closeHeld();
    drumMode.closePianoNotes();
  }
  renderNote();
  renderInstrument();
  save('instrument', instrumentChoice.value);
});
byId('instrument-preview').addEventListener('click', () => {
  stopPreviews();
  previewNote('A4');
});
byId('live-sustain').addEventListener('change', event => audio.setSustain(event.target.checked));
for (const id of ['live-attack', 'live-release']) byId(id).addEventListener('input', () => {
  const attack = Number(byId('live-attack').value);
  const releaseTime = Number(byId('live-release').value);
  audio.setEnvelope(attack / 1000, releaseTime / 1000);
  byId('attack-value').value = attack;
  byId('release-value').value = releaseTime;
});

function renderNote(note) {
  let latest;
  const physical = new Set();
  const sounding = new Set();
  for (const press of noteEvents.active()) {
    if (press.drum || press.revision !== audio.liveRevision) continue;
    latest = press;
    sounding.add(press.midi);
    physical.add(press.note);
  }
  if (note) keys.get(note)?.classList.toggle('key-pressed', physical.has(note));
  else for (const [key, element] of keys) element.classList.toggle('key-pressed', physical.has(key));
  for (const pitch of playbackPitches) sounding.add(pitch);
  const currentPitch = playbackPitches.at(-1) ?? latest?.midi;
  byId('active-note').textContent = sounding.size ? [...sounding].map(pitchName).join(' · ') : '—';
  byId('frequency').textContent = currentPitch === undefined ? '— Hz' : frequencyForMidi(currentPitch).toFixed(2) + ' Hz · MIDI ' + currentPitch;
}

function showPlaybackPitches(pitches) {
  if (pitches.length === playbackPitches.length && pitches.every((pitch, index) => pitch === playbackPitches[index])) return;
  playbackPitches = pitches;
  const highlighted = new Map();
  const displayKey = pitch => pitch >= 60 && pitch <= 72 ? pitch : 60 + pitch % 12;
  for (const pitch of pitches) {
    const midi = displayKey(pitch);
    if (!highlighted.has(midi)) highlighted.set(midi, []);
    highlighted.get(midi).push(pitchName(pitch));
  }
  for (const [note, key] of keys) {
    const labels = highlighted.get(keyMidi.get(note));
    key.classList.toggle('key-playback', Boolean(labels));
    if (labels) key.dataset.playbackNotes = labels.join(' · ');
    else delete key.dataset.playbackNotes;
  }
  byId('recording-playing-notes').textContent = pitches.length ? pitches.map(pitchName).join(' · ') : '—';
  const last = pitches.at(-1);
  if (last !== undefined && !byId('instrument').hidden) {
    const midi = displayKey(last);
    const key = keys.get(pitchName(midi));
    const shell = byId('piano').parentElement;
    if (key && shell.scrollWidth > shell.clientWidth) {
      const viewport = shell.getBoundingClientRect();
      const bounds = key.getBoundingClientRect();
      if (bounds.left < viewport.left) shell.scrollLeft += bounds.left - viewport.left - 8;
      else if (bounds.right > viewport.right) shell.scrollLeft += bounds.right - viewport.right + 8;
    }
  }
  renderNote();
}

function startInput(press) {
  const { note, id, source, tap } = press;
  if (pageName === 'drums') {
    press.drum = true;
    drumMode.hit(note);
    if (tap) noteEvents.noteOff(press);
    return;
  }
  press.midi = soundingMidi(note);
  press.revision = audio.liveRevision;
  press.instrument = instrumentChoice.value;
  press.take = recordingLibrary.recorder.session;
  stopPreviews();
  function sound() {
    if (!noteEvents.isHeld(press)) return;
    press.voice = audio.startLive(press.midi, press.revision, tap ? .23 : undefined);
    if (press.voice) {
      press.voice.input = source;
      if (tap) press.voice.onended = () => { if (noteEvents.isHeld(press)) noteEvents.noteOff(press); };
      noteEvents.voiceStarted(press);
      if (pageName === 'studio') drumMode.pianoDown(press);
      const captured = recordingLibrary.recorder.noteOn(press.take, id, press.midi, press.instrument);
      if (captured === 'limit') recordingLibrary.finish('Recording limit reached. Save to keep this take.');
    } else if (tap) noteEvents.noteOff(press);
  }
  renderNote(note);
  recordNote(press);
  if (audio.running) sound();
  else audio.enable().then(sound).catch(() => { if (tap && noteEvents.isHeld(press)) noteEvents.noteOff(press); });
}

function stopInput(press) {
  if (press.drum) return;
  drumMode.pianoUp(press.id);
  recordingLibrary.recorder.noteOff(press.id);
  followLesson.release(press);
  audio.release(press.voice);
  renderNote(press.note);
}

function previewLessonNotes(pitches) {
  stopPreviews();
  const sounding = new Set([...noteEvents.active()].filter(press => press.revision === audio.liveRevision).map(press => press.midi));
  for (const pitch of pitches) if (!sounding.has(pitch)) previewPitch(pitch);
}

function previewNote(note) { previewPitch(keyMidi.get(note)); }

function previewPitch(pitch) {
  const revision = previewRevision;
  audio.enable().then(() => {
    if (revision !== previewRevision) return;
    addPreviewVoice(audio.startPreview(pitch, .39));
  }).catch(() => {});
}

function addPreviewVoice(voice) {
  if (!voice) return;
  previewVoices.add(voice);
  voice.onended = () => previewVoices.delete(voice);
}

function stopPreviews() {
  previewRevision++;
  for (const voice of previewVoices) audio.cancel(voice);
  previewVoices.clear();
}

function releaseLiveNotes() {
  drumMode.closePianoNotes();
  recordingLibrary.recorder.closeHeld();
  audio.releaseLive();
  stopPreviews();
  followLesson.clearHeld();
  renderNote();
}

const octaveControl = byId('live-octave');
const transposeControl = byId('live-transpose');
const scaleControl = byId('live-scale');
const tonicControl = byId('live-tonic');
const lessonOctave = byId('follow-octave');
const lessonTranspose = byId('follow-transpose');

function offsetOptions(control, limit) {
  for (let value = -limit; value <= limit; value++) {
    control.add(new Option(value > 0 ? '+' + value : String(value), value));
  }
  control.value = '0';
}

offsetOptions(octaveControl, 2);
offsetOptions(transposeControl, 12);
offsetOptions(lessonOctave, 2);
offsetOptions(lessonTranspose, 12);
for (const [id, { name }] of scales) scaleControl.add(new Option(name, id));
for (let pitchClass = 0; pitchClass < 12; pitchClass++) {
  const name = pitchName(60 + pitchClass).slice(0, -1).replace('#', '♯');
  tonicControl.add(new Option(name, pitchClass));
}

function soundingMidi(note) {
  const local = pageName === 'lessons' ? songKeyMapping : undefined;
  return keyMidi.get(note) + (useWrittenPitch ? 0 : 12 * (local?.octave ?? octaveShift) + (local?.transpose ?? transpose));
}

function renderPitchControls() {
  const scale = useWrittenPitch ? '' : scaleControl.value;
  const tonic = Number(tonicControl.value);
  tonicControl.disabled = !scale;
  for (const [note, key] of keys) {
    const midi = soundingMidi(note);
    const scaleNote = inScale(midi, tonic, scale);
    key.classList.toggle('key-in-scale', scaleNote);
    key.setAttribute('aria-description', `Sounds ${pitchName(midi)}, MIDI ${midi}${scaleNote ? ', in selected scale' : ''}.`);
  }
  const low = soundingMidi(notes[0]);
  const high = soundingMidi(notes.at(-1));
  octaveControl.value = String(octaveShift);
  transposeControl.value = String(transpose);
  lessonOctave.value = String(songKeyMapping?.octave ?? octaveShift);
  lessonTranspose.value = String(songKeyMapping?.transpose ?? transpose);
  byId('follow-range').textContent = 'Playable pitches ' + pitchName(low) + '–' + pitchName(high);
  byId('live-range').textContent = `Sounding range ${pitchName(low)}–${pitchName(high)} · MIDI ${low}–${high}`;
}

for (const control of [octaveControl, transposeControl, lessonOctave, lessonTranspose]) {
  control.addEventListener('change', () => {
    if (songKeyMapping && control === lessonOctave) songKeyMapping.octave = Number(control.value);
    else if (songKeyMapping && control === lessonTranspose) songKeyMapping.transpose = Number(control.value);
    else if (control === octaveControl || control === lessonOctave) octaveShift = Number(control.value);
    else transpose = Number(control.value);
    releaseLiveNotes();
    renderPitchControls();
    renderTargetKey();
  });
}
scaleControl.addEventListener('change', renderPitchControls);
tonicControl.addEventListener('change', renderPitchControls);

function clearSongPlayback(notify) {
  if (!songPlayback) return;
  const { timer, frame, voices, onStop } = songPlayback;
  songPlayback = undefined;
  clearInterval(timer);
  cancelAnimationFrame(frame);
  for (const voice of voices) audio.cancel(voice);
  showPlaybackPitches([]);
  byId('recording-now-playing').hidden = true;
  if (notify) onStop();
}

function stopSongPlayback() { clearSongPlayback(true); }

function pauseSongPlayback() {
  if (!songPlayback) return 0;
  const { origin, offset, speed, duration } = songPlayback;
  const position = origin === undefined ? offset : Math.min(duration, Math.max(offset, (audio.time - origin) * speed * 1000));
  clearSongPlayback(false);
  return position;
}

async function playSong(sequence, onStop, speed = 1, offset = 0) {
  stopSongPlayback();
  const playback = { voices: new Set(), cues: new Set(), onStop, offset, speed, duration: sequence.durationMs };
  songPlayback = playback;
  byId('recording-now-playing').hidden = pageName !== 'recordings';
  try {
    await audio.enable();
    if (sequence.notes.some(note => instruments.get(note.instrument)?.sample)) await audio.samplesReady;
    if (songPlayback !== playback) return;
    const resumeAt = audio.time + .05;
    const origin = playback.origin = resumeAt - offset / (1000 * speed);
    let index = 0;

    function schedule() {
      if (!audio.running) return;
      const now = audio.time;
      while (index < sequence.notes.length) {
        const { pitch, startMs, durationMs, instrument, velocity } = sequence.notes[index];
        const start = origin + startMs / (1000 * speed);
        if (start > now + .15) break;
        index++;
        const end = start + durationMs / (1000 * speed);
        if (end <= Math.max(now, resumeAt)) continue;
        const at = Math.max(start, now, resumeAt);
        const voice = sequence.percussion ? audio.hit(gmDrum(pitch), at) : audio.schedule(pitch, at, end, instruments.get(instrument), velocity);
        if (!voice) continue;
        playback.voices.add(voice);
        voice.onended = () => playback.voices.delete(voice);
        if (!sequence.percussion) playback.cues.add({ pitch, at, end });
      }
      if (now >= origin + sequence.durationMs / (1000 * speed)) stopSongPlayback();
    }

    schedule();
    if (songPlayback === playback) {
      playback.timer = setInterval(schedule, 25);
      if (!sequence.percussion) {
        function renderPlayback() {
          if (songPlayback !== playback) return;
          const now = audio.time;
          const pitches = new Set();
          for (const cue of playback.cues) {
            if (cue.end <= now) playback.cues.delete(cue);
            else if (cue.at <= now) pitches.add(cue.pitch);
          }
          showPlaybackPitches([...pitches]);
          playback.frame = requestAnimationFrame(renderPlayback);
        }
        playback.frame = requestAnimationFrame(renderPlayback);
      }
    }
  } catch (error) {
    if (songPlayback !== playback) return;
    stopSongPlayback();
    throw error;
  }
}

let whiteKeyWrap;
notes.forEach((note, index) => {
  const key = document.createElement('button');
  const black = note.includes('#');
  const shortcut = shortcuts[index];
  const label = document.createElement('span');
  const shortcutLabel = document.createElement('kbd');
  key.type = 'button';
  key.className = black ? 'piano-key black-key' : 'piano-key white-key';
  key.setAttribute('aria-label', note.replace('#', ' sharp ') + ', shortcut ' + shortcut);
  key.setAttribute('aria-keyshortcuts', shortcut);
  label.textContent = note.replace('#', '♯');
  label.className = 'key-label';
  shortcutLabel.textContent = shortcut;
  key.append(label, shortcutLabel);
  key.dataset.note = note;
  key.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    key.setPointerCapture(event.pointerId);
    noteEvents.noteOn({ source: 'On-screen', key: event.pointerId, note });
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    key.addEventListener(type, event => noteEvents.noteOff({ source: 'On-screen', key: event.pointerId, note }));
  }
  key.addEventListener('click', event => {
    // Real pointers and focused keyboard presses already use their own down/up events.
    if (event.detail !== 0 || event.pointerType) return;
    noteEvents.noteOn({ source: 'On-screen', key: 'activation:' + note, note, tap: true });
  });
  if (!black) {
    whiteKeyWrap = document.createElement('div');
    whiteKeyWrap.className = 'white-key-wrap';
    byId('piano').append(whiteKeyWrap);
  }
  whiteKeyWrap.append(key);
  keys.set(note, key);
  shortcutByCode.set('Key' + shortcut, note);
});

function keyboardInput(event) {
  const activation = event.key === 'Enter' || event.key === ' ';
  const focused = activation ? event.target.closest?.('.piano-key') : null;
  if (focused) return { key: 'focused:' + (event.code || event.key), note: focused.dataset.note };
  return { key: event.code, note: shortcutByCode.get(event.code) };
}

window.addEventListener('keydown', event => {
  if (!byId('sidebar').hidden || (byId('instrument').hidden && pageName !== 'drums') ||
      event.ctrlKey || event.metaKey || event.altKey ||
      event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const input = keyboardInput(event);
  if (!input.note) return;
  event.preventDefault();
  noteEvents.noteOn({ source: 'Keyboard', ...input, repeat: event.repeat });
});
window.addEventListener('keyup', event => {
  const input = keyboardInput(event);
  if (event.key === 'Enter' || event.key === ' ') {
    input.key = 'focused:' + (event.code || event.key);
    if (!noteEvents.has('Keyboard', input.key)) return;
    event.preventDefault();
  }
  else if (!input.note) return;
  noteEvents.noteOff({ source: 'Keyboard', ...input });
});
window.addEventListener('blur', () => {
  noteEvents.releaseWhere(press => press.source !== 'ESP32', 'Accepted · blur cleanup');
  releaseLiveNotes();
});

function traceNote(event, active) {
  if (!noteDebug.open) return;
  const held = [...active].map(({ source, note }) => `${source} ${note}`).join(', ');
  const note = event.midi === undefined ? event.note : `${event.note} → ${pitchName(event.midi)} (${event.midi})`;
  const line = event.source + ' · ' + (event.raw ?? event.type) + ' · ' + (note ?? '—') +
    ' · ' + event.result + ' · voices ' + event.voices + ' · held ' + (held || '—');
  debugEntries.set(event, line);
  if (debugEntries.size > 30) debugEntries.delete(debugEntries.keys().next().value);
  noteLog.textContent = [...debugEntries.values()].join('\n');
  noteLog.scrollTop = noteLog.scrollHeight;
}

function renderUsb(state, detail, label, disabled = false) {
  byId('settings-connect').textContent = label;
  byId('settings-connect').disabled = disabled;
  byId('settings-connection').textContent = state + ' · ' + detail;
  byId('usb-live').textContent = 'USB ' + state.toLowerCase();
  byId('usb-live').dataset.state = state.toLowerCase();
  byId('usb-state').textContent = state === 'Disconnected' ? 'Ready when you are' : state;
  byId('status').textContent = detail;
  byId('usb-summary').textContent = state + ' · ' + detail;
  connect.textContent = label;
  connect.disabled = disabled;
  byId('device-action').disabled = disabled;
  byId('device-action').textContent = state === 'Connected' ? 'Disconnect USB ›' : 'Set up a device ›';
}

const hardwarePins = [4, 13, 12, 14, 27, 26, 25, 19, 32, 15, 21, 23, 22];
for (const [index, note] of notes.entries()) {
  const row = byId('hardware-mapping').insertRow();
  for (const value of [note, hardwarePins[index], shortcuts[index]]) row.insertCell().textContent = value;
}

byId('device-action').addEventListener('click', () => connect.click());
byId('note-bars').replaceChildren(...Array.from({ length: 19 }, (_, index) => {
  const bar = document.createElement('span');
  bar.style.height = 12 + (index * 17 + 13) % 28 + 'px';
  return bar;
}));

function releaseUsbNotes() {
  noteEvents.releaseWhere(press => press.source === 'ESP32', 'Accepted · USB cleanup');
  audio.releaseInput('ESP32');
}

const toggleUsb = setupWebSerial(navigator.serial, {
  renderUsb,
  renderDebug(count, lines) {
    byId('serial-count').textContent = count.toLocaleString() + ' bytes received';
    const log = byId('serial-lines');
    log.textContent = lines || 'Waiting for complete lines…';
    log.scrollTop = log.scrollHeight;
  },
  enableAudio: audio.enable,
  releaseUsbNotes,
  onUnparsed: noteEvents.unparsed,
  onNote(event, raw) {
    const input = { source: 'ESP32', key: event.note, note: event.note, raw };
    if (event.type === 'ON') noteEvents.noteOn(input);
    else noteEvents.noteOff(input);
  }
});
connect.addEventListener('click', toggleUsb);

renderVolume();
renderPage();
renderActivity();
