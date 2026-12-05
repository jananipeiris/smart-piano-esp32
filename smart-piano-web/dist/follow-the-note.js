import { createSequence, pitchName, pitchNumber } from './song-sequence.js';
import { groupOnsets } from './practice-sections.js';
import { setupLessonTimeline } from './lesson-timeline.js';

export function parseLessonNotes(text) {
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  if (!tokens.length) throw new Error('Enter at least one note to start.');
  if (tokens.length > 10000) throw new Error('Use at most 10,000 notes in one lesson.');
  return tokens.map((token, index) => {
    const pitch = pitchNumber(token);
    const spelling = /^([A-Ga-g])([#♯bB♭]?)(-?\d+)$/.exec(token);
    if (!spelling || pitch === undefined || pitch < 24 || pitch > 108) {
      throw new Error(`Note ${index + 1} (${token}) is outside the available pitch range C1–C8, or is invalid.`);
    }
    const [, letter, accidental, octave] = spelling;
    return { pitch, label: letter.toUpperCase() + (accidental.toLowerCase() === 'b' ? '♭' : accidental === '♯' ? '#' : accidental) + octave };
  });
}

export function setupFollowTheNote(section, { activate, highlight, preview, releaseInputs, playSong, stopSong, saveNotes }) {
  const form = section.querySelector('form');
  const input = section.querySelector('textarea');
  const error = section.querySelector('#follow-error');
  const next = section.querySelector('#follow-next');
  const progress = section.querySelector('#follow-progress');
  const mistakesOutput = section.querySelector('#follow-mistakes');
  const accuracyOutput = section.querySelector('#follow-accuracy');
  const songOutput = section.querySelector('#follow-song');
  const timing = section.querySelector('#follow-timing');
  const feedback = section.querySelector('#follow-feedback');
  const hint = section.querySelector('#follow-hint');
  const restart = section.querySelector('#follow-restart');
  const pause = section.querySelector('#follow-pause');
  const rhythmOutput = section.querySelector('#follow-rhythm');
  const beat = section.querySelector('#follow-beat');
  const listen = section.querySelector('#follow-listen');
  const listenStop = section.querySelector('#follow-listen-stop');
  const saveButton = section.querySelector('#follow-save-notes');
  const saveStatus = section.querySelector('#follow-save-status');
  const timeline = setupLessonTimeline(section.querySelector('#follow-timeline'));

  let sequence = [];
  let labels = [];
  let step = 0;
  let mistakes = 0;
  let phase = 'Idle';
  let song;
  let pastedTimeline;
  let saving = false;
  let restTimer;
  let restDeadline = 0;
  let restRemaining = 0;
  let timingAttempts = 0;
  let onTime = 0;
  let expectedAt;
  let pausedAt;
  let listening = false;
  let cueFrame;
  const chord = new Map();
  const mustRelease = new Map();
  const paused = () => phase === 'Paused';
  const chordPitches = () => new Set([...chord.values()].map(event => event.midi));
  const playPrompt = 'Play the highlighted note on the ESP32 or virtual piano.';

  function accuracy() { return Math.round(step * 100 / (step + mistakes)); }

  function finishRest() {
    restRemaining = 0;
    restTimer = undefined;
    phase = 'WaitingForNote';
    render(playPrompt);
  }

  function waitForRest() {
    if (restRemaining <= 0) return false;
    phase = 'Ready';
    restDeadline = performance.now() + restRemaining;
    restTimer = setTimeout(finishRest, restRemaining);
    render(`Rest for ${(restRemaining / 1000).toFixed(2)} s.`);
    return true;
  }

  function renderBeat() {
    cancelAnimationFrame(cueFrame);
    beat.hidden = song?.mode !== 'rhythm' || paused() || !sequence[step];
    if (beat.hidden) return;
    if (expectedAt === undefined) {
      beat.textContent = 'Play the first target to set the rhythm.';
      beat.dataset.due = 'false';
      return;
    }
    const remaining = expectedAt - performance.now();
    beat.dataset.due = String(!restRemaining && Math.abs(remaining) <= 150);
    beat.textContent = remaining > 150 ? `Next beat in ${(remaining / 1000).toFixed(1)} s` :
      restRemaining ? 'Wait for the rest to finish' : remaining >= -150 ? 'Play now' : 'Beat passed · play the target to continue';
    if (remaining >= -150) cueFrame = requestAnimationFrame(renderBeat);
  }

  function render(message) {
    const target = sequence[step];
    const label = labels[step];
    section.dataset.state = phase;
    timeline.update(step);
    progress.textContent = sequence.length ? Math.floor(step / sequence.length * 100) + '%' : '0%';
    mistakesOutput.textContent = mistakes;
    accuracyOutput.textContent = step + mistakes ? accuracy() + '%' : '—';
    next.textContent = restRemaining > 0 && target ? 'Rest → ' + label : label ?? (sequence.length ? 'Complete' : '—');
    hint.disabled = !target || paused() || restRemaining > 0;
    restart.disabled = !sequence.length;
    pause.disabled = !target || listening;
    listen.hidden = (!song && !pastedTimeline) || listening;
    listen.textContent = song ? 'Listen to song' : 'Play notes';
    listenStop.hidden = !listening;
    saveButton.hidden = !pastedTimeline;
    saveButton.disabled = saving;
    pause.textContent = paused() ? 'Resume' : 'Pause';
    feedback.textContent = message;
    songOutput.hidden = !song;
    songOutput.textContent = song?.title ?? '';
    timing.hidden = !song || !target;
    rhythmOutput.hidden = song?.mode !== 'rhythm';
    rhythmOutput.textContent = timingAttempts ? `Rhythm accuracy ${Math.round(onTime * 100 / timingAttempts)}% · ±150 ms` : 'Rhythm practice · first onset sets the clock';
    if (song && target) {
      const { startMs, notes } = song.groups[step];
      const duration = Math.max(...notes.map(note => note.durationMs));
      timing.textContent = `Song time ${(startMs / 1000).toFixed(2)} s · ${target.length > 1 ? 'Chord' : 'Note'} length ${(duration / 1000).toFixed(2)} s`;
    }
    renderBeat();
    highlight();
  }

  function reportProgress() {
    song?.onProgress({
      accuracy: step + mistakes ? accuracy() : 100,
      mistakes, correct: step, timingAttempts, onTime,
      rhythmAccuracy: timingAttempts ? Math.round(onTime * 100 / timingAttempts) : 100,
      completion: Math.floor(step / sequence.length * 100)
    });
  }

  function reset(checkpoint) {
    if (listening) stopSong();
    releaseInputs();
    step = checkpoint?.correct ?? 0;
    mistakes = checkpoint?.mistakes ?? 0;
    timingAttempts = checkpoint?.timingAttempts ?? 0;
    onTime = checkpoint?.onTime ?? 0;
    phase = 'Ready';
    chord.clear();
    mustRelease.clear();
    expectedAt = undefined;
    clearTimeout(restTimer);
    restRemaining = song?.gaps[step] ?? 0;
    activate(Boolean(song));
    timeline.load(labels);
    if (!waitForRest()) { phase = 'WaitingForNote'; render(playPrompt); }
    reportProgress();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const parsed = parseLessonNotes(input.value);
      sequence = parsed.map(note => [note.pitch]);
      labels = parsed.map(note => note.label);
    } catch (problem) {
      error.textContent = problem.message;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    error.textContent = '';
    input.removeAttribute('aria-invalid');
    song = undefined;
    pastedTimeline = createSequence(sequence.map(([pitch], index) => ({ pitch, startMs: index * 500, durationMs: 450 })), sequence.length * 500);
    saveStatus.textContent = '';
    reset();
  });
  input.addEventListener('input', () => {
    error.textContent = '';
    input.removeAttribute('aria-invalid');
  });
  restart.addEventListener('click', () => reset());

  listen.addEventListener('click', () => {
    const performance = song?.timeline ?? pastedTimeline;
    if (!performance || listening) return;
    pauseLesson();
    listening = true;
    render('Listening to the song. Practice progress is paused.');
    playSong(performance, () => {
      listening = false;
      render(sequence[step] ? 'Playback ended. Resume when you are ready.' : 'Lesson complete.');
    }).catch(() => render('Playback could not start. Try again or resume practice.'));
  });
  listenStop.addEventListener('click', stopSong);
  saveButton.addEventListener('click', async () => {
    if (!pastedTimeline || saving) return;
    const performance = pastedTimeline;
    saving = saveButton.disabled = true;
    saveStatus.textContent = 'Saving notes…';
    try {
      await saveNotes('Practice notes · ' + labels.slice(0, 4).join(' '), performance);
      if (pastedTimeline === performance) saveStatus.textContent = 'Saved to Song Library. Select it there to play or rename it.';
    } catch (error) {
      if (pastedTimeline === performance) saveStatus.textContent = error.message || 'Could not save these notes.';
    } finally { saving = saveButton.disabled = false; }
  });

  function pauseLesson() {
    if (!sequence[step] || paused()) return;
    phase = 'Paused';
    pausedAt = performance.now();
    chord.clear();
    if (restRemaining > 0) {
      clearTimeout(restTimer);
      restRemaining = Math.max(0, restDeadline - performance.now());
    }
    render('Lesson paused.');
  }

  pause.addEventListener('click', () => {
    if (!paused()) {
      pauseLesson();
      return;
    }
    phase = 'Ready';
    if (expectedAt !== undefined) expectedAt += performance.now() - pausedAt;
    activate(Boolean(song));
    if (!waitForRest()) { phase = 'WaitingForNote'; render(playPrompt); }
  });

  hint.addEventListener('click', () => {
    const target = sequence[step];
    if (!target || paused() || restRemaining > 0) return;
    feedback.textContent = `Hint · Listen for ${labels[step]}, then play it.`;
    preview(target);
  });

  return {
    pause: pauseLesson,
    clearHeld() {
      if (!chord.size) return;
      chord.clear();
      highlight();
    },
    startSong(timeline, title, { mode, checkpoint, onProgress }) {
      pastedTimeline = undefined;
      saveStatus.textContent = '';
      let restIndex = 0;
      const groups = groupOnsets(timeline.notes);
      const gaps = groups.map(note => {
        const rest = timeline.rests[restIndex];
        if (!rest || rest.startMs >= note.startMs) return 0;
        restIndex++;
        return rest.durationMs;
      });
      song = { groups, gaps, title, mode, onProgress, timeline };
      sequence = groups.map(group => [...new Set(group.notes.map(note => note.pitch))]);
      labels = sequence.map(target => target.map(pitchName).join(' + '));
      reset(checkpoint?.correct < sequence.length ? checkpoint : undefined);
    },
    get targets() {
      if (paused() || restRemaining > 0) return [];
      const pitches = chordPitches();
      return (sequence[step] ?? []).filter(note => !pitches.has(note));
    },
    release(event) {
      mustRelease.delete(event.id);
      if (chord.delete(event.id)) highlight();
    },
    press(event) {
      const target = sequence[step];
      if (!target || !['WaitingForNote', 'Correct', 'Wrong'].includes(phase)) return;
      const note = event.midi;
      if (!target.includes(note)) {
        phase = 'Wrong';
        mistakes++;
        render(`Played ${pitchName(note)}. Try ${labels[step]}.`);
        reportProgress();
        return;
      }
      if ([...mustRelease.values()].includes(note)) {
        render(`Release ${pitchName(note)} before playing it again.`);
        return;
      }
      phase = 'WaitingForNote';
      chord.set(event.id, { midi: note, at: performance.now() });
      const pitches = chordPitches();
      if (pitches.size < target.length) {
        render(`Hold ${[...pitches].map(pitchName).join(' + ')} and play ${target.filter(key => !pitches.has(key)).map(pitchName).join(' + ')}.`);
        return;
      }
      let rhythm = '';
      const firstAt = Math.min(...[...chord.values()].map(press => press.at));
      if (song?.mode === 'rhythm') {
        if (expectedAt !== undefined) {
          timingAttempts++;
          const difference = firstAt - expectedAt;
          if (Math.abs(difference) <= 150) onTime++;
          rhythm = Math.abs(difference) <= 150 ? ' On time.' : (difference < 0 ? ' Early.' : ' Late.');
        }
        if (song.groups[step + 1]) expectedAt = firstAt + song.groups[step + 1].startMs - song.groups[step].startMs;
      }
      for (const [id, press] of chord) mustRelease.set(id, press.midi);
      chord.clear();
      step++;
      const upcoming = sequence[step];
      phase = upcoming ? 'Correct' : 'Completed';
      reportProgress();
      restRemaining = song?.gaps[step] ?? 0;
      if (waitForRest()) return;
      render((!upcoming ? 'Lesson complete.' : upcoming.length === 1 && upcoming[0] === note
        ? `Correct. Release ${pitchName(note)} and press it again.`
        : `Correct. Next ${upcoming.length > 1 ? 'chord' : 'note'} is ${labels[step]}.`) + rhythm);
    }
  };
}
