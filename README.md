# Smart Piano Studio

## Run locally

From the project folder, start the static web server in PowerShell.

```powershell
py -m http.server 8000 --bind 127.0.0.1 --directory smart-piano-web/dist
```

Open [Smart Piano Studio](http://127.0.0.1:8000/) in desktop Chrome or Edge for USB support. Stop the server with Ctrl+C. No build or package install is needed.

The workspace links are **Free Play**, **Learning Mode**, **Song Library**, **Recording Studio**, **Drum Studio**, **Student Progress**, and **Settings and Diagnostics**. Existing bookmarks such as `#studio`, `#lessons`, and `#recordings` continue to work.

## Play and practice

- Click or tap a piano key, or use the shortcut printed on it. White keys use A S D F G H J K. Black keys use W E T Y U.
- Tab to a key and press Space or Enter to play it.
- **Settings and Diagnostics** has USB connect/disconnect, the raw serial monitor, an A4 audio test, output level, mute, theme, a stop-all-sound control, and the dashboard GPIO reference. The future expansion section describes unavailable hardware without changing the pin map.
- In Lessons, choose an exercise and play the highlighted notes in order. Activity shows the last 20 notes and their input sources. Progress, activity, theme, and audio preferences are stored in this browser.

### Live pitch and scales

Use the pitch controls above the Studio keyboard. **Octave shift** runs from −2 to +2 and **Transpose** from −12 to +12 semitones. They combine as `sounding MIDI = physical MIDI + 12 × octave shift + transpose`. The 13 physical key identities remain C4–C5 (MIDI 60–72). The readout shows the sounding note, frequency, and MIDI number. Settings start at zero on a page reload.

Select a **Scale** and **Tonic** to mark matching sounding pitches on the keyboard. Every key remains playable. Adjusting octave or transpose releases held audio voices. Release and press a held button again to hear its new pitch. Built-in exercises use their written pitches, Follow-the-Note matches the mapped sounding pitch, and Song Library auto-play uses the song's selected pitches and timing.

### Phase 1 checks

```powershell
py smart-piano-web/tests/run-phase1.py --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'
```

The test starts an isolated localhost copy and a temporary Chrome profile. It exercises the real Web Audio engine with simulated USB serial input. It covers all 13 MIDI mappings, tuning bounds, scale highlights, independent chord release, instrument-change cleanup, disconnect/reconnect, MIDI tempo and rests, built-in and Follow-the-Note lessons, and song auto-play.

Run the remaining-phase suite with `py smart-piano-web/tests/run-phase1.py --suite workstation --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'`. It checks local sample decoding, sustain and envelope, drum assignments and loops, mixed-channel MIDI, chord and rhythm practice, and IndexedDB progress and scores.

For the physical check, connect the ESP32 in desktop Chrome or Edge. At zero shift, verify C4 reads MIDI 60 and A4 reads MIDI 69 at 440 Hz. Hold C4, E4 and G4 together, then release them one at a time. Hold G4 while changing the octave, verify the note fades out, then release and press it again to hear the new pitch. Unplug while holding a note and verify it clears, then reconnect and try a lesson.

### Follow-the-Note

Open **Learning Mode** and expand **Practice your own notes**. Paste a sequence such as `C4 D4 E4 F4 G4` and click **Start lesson**. The timeline shows completed, current, and upcoming notes and scrolls with the lesson. Press the highlighted key on the ESP32, play it on the virtual piano, or use the laptop keyboard. A wrong pitch sounds normally and adds a mistake. Release the key and press it again for a repeated pitch. The lesson compares sounding MIDI pitches. Expand **Lesson pitch mapping** to adjust the shared octave or transposition. The preloaded built-in exercises still use their written pitches.

**Hint** previews the target through the current volume and mute settings. Playing the piano stops that preview before the live note begins. **Pause** freezes scoring, **Resume** continues at the same note, and **Restart** silences held audio and resets the sequence and mistake count. Custom lesson progress lasts for the current page session. Open **Note event diagnostics** to inspect raw USB messages, accepted or ignored transitions, active inputs, and the number of live audio voices started. Repeated `NOTE_ON` messages without `NOTE_OFF` for the same source and key start zero extra voices. A fresh `NOTE_OFF` / `NOTE_ON` pair is accepted without a time-based filter.

After pasting a sequence, click **Play notes** to hear it at 120 BPM or **Save notes to Song Library** to keep it. Playback pauses lesson scoring. Open **Song Library**, select the saved title, and click **Play saved song** to replay it.

Run the Follow-the-Note suite with `py smart-piano-web/tests/run-phase1.py --suite follow-note --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'`. For a hardware check, open the note diagnostics, try `C4 C4 D4`, and confirm one accepted key-down with `voices 1` and one key-up per physical press. Try **Hint** followed immediately by the same button, rapid repeat presses, an unplug/reconnect with a button held, and a chord from an imported song.

### Song Library

1. Open **Song Library**. Use **Search saved songs** to filter by title. Paste notes such as `C4 C4 G4 REST G4 A4` and click **Load notes**, or choose a `.mid` or `.midi` file, select a track and MIDI channel, then click **Load track**. For pasted notes, the BPM sets the length of each note or `REST` to one beat. MIDI channel 10 is labeled separately and previews through the local drum kit.
2. Check the piano roll and any pitches listed outside C4–C5. **Original pitches** is the default. Choose a listed semitone or octave shift if the entire song fits, or open **Edit pitches and timing** and apply explicit edits. Auto-play can preview the original pitches across the MIDI range. Its tone comes from Studio's existing synthesizer.
3. Name the song and click **Save song**. To rename an existing song, change its title and save again. The songs and latest completion scores are stored in IndexedDB for the current browser profile and localhost address. **Delete song** also removes its score.
4. Use **Auto-play** to hear the selected pitches with recorded durations, overlapping notes, and rests. Use **Learn song** to practice on the ESP32. **Listen to song** in the lesson pauses scoring while it plays the current song or practice section. Hold simultaneous targets together to complete a chord. **Step-by-step** waits for the correct pitches. **Rhythm practice** shows a beat countdown and grades the interval between onsets within ±150 ms. The first onset sets the clock and a timing miss affects rhythm accuracy without blocking the next step. Rests are enforced and displayed note lengths are a guide. Pitch accuracy uses correct steps and wrong-note attempts.
5. For a song wider than C4–C5, click the suggested **Start section** button, which displays the section and its shift before starting. You can also choose a **Practice section** and **Section shift** yourself. The original song is preserved. Song Library lessons open with zero input shift so their chosen practice pitches map directly to the buttons. Free Play keeps its own tuning. A chord wider than the keyboard needs an explicit edit or a different MIDI channel. Saved songs keep checkpoints by section, shift, and mode.

MIDI parsing runs in the browser using the file's note events and tempo map, or SMPTE timing when present. Playback uses note-on/off timing and does not reproduce MIDI instrument programs, sustain pedal, or other controller effects. MP3 files are outside the current import flow.

### Recordings

1. Click **Record** above the piano in **Free Play** or **Recording Studio**. Wait for the recording status, then play the ESP32 keys, the virtual piano, or the laptop shortcuts. Switching between these two workspaces keeps the same take. Changing instrument, octave, or transpose closes held notes at their original pitch. Release those keys before pressing them again at the new pitch.
2. Click **Stop**. In Free Play, **Stop recording** opens the take in Recording Studio. Expand **Recording name and playback speed** to name it, then click **Save**. Select a saved recording and click **Play** to hear it directly or **Load** to edit it. **Rename** changes its saved name and **Delete** removes it from this browser. Moving away from both piano workspaces stops the current take and keeps it as an unsaved draft.
3. Choose **Play** to hear the stored pitches and instruments. The same button pauses and resumes playback. Speed ranges from 0.5× to 2×. Expand the panel below the keyboard to see the piano roll, edit notes, or import and export JSON. **Export MIDI** is in the transport above the keys.
4. Choose a **Transpose preview** amount and click **Play** to audition it. **Save As New Song** adds a separate copy with that shift to the Song Library. The original recording keeps its pitches. JSON and MIDI exports use the original recording, including applied note edits.
5. **Export JSON** keeps Studio instrument IDs and precise times. **Import JSON** accepts this app’s version 1 files. **Export MIDI** writes a Standard MIDI File with 1 ms timing resolution and General MIDI program equivalents. If a take requires more than 15 channels because of overlapping identical pitches or instrument combinations, use JSON to preserve it.

Piano note-on and note-off times use monotonic milliseconds measured from Record. The captured note stores its MIDI pitch, start, end, duration, instrument ID, and fixed velocity **100/127** for input without velocity sensing. Leading gaps, rests, overlaps, and trailing silence remain part of the take. The take stores key release times. Sustain pedal changes and release-envelope tails are outside the recording format. Recordings are kept in IndexedDB for the current browser profile and localhost address.

Run the recording suite with `py smart-piano-web/tests/run-phase1.py --suite recordings --chrome 'C:/Program Files/Google/Chrome/Application/chrome.exe'`.

### Instruments and Drum Pads

- Choose a sound from **Instrument** or the preset buttons above the piano. Use **Audition** to hear the selected sound. The seven sampled presets use original synthesized recordings included with the project. The Studio triangle is still available, and each preset can fall back to browser synthesis while its sample loads or if decoding fails. **Sustain** is next to the output level. **Attack** and **Release** are above the keys. Instrument changes release held voices. Volume and mute control the shared laptop output.
- Open **Drum Studio**. Choose **Pearl Acoustic** for recordings of a real drum kit, or choose Standard, Beat, or Live for the existing sounds. Each pad can be reassigned. Set the tempo and length, then click **Record pattern**. Drum hits snap to sixteenth notes. Click **Play loop**, then open **Free Play** to play along without stopping the loop. **Record piano layer** arms a one-loop overdub starting at the next loop boundary. Play once **Recording piano layer** appears. Each note keeps its selected instrument and sounding pitch. The piano and drums loop together, and the pattern and assignments persist locally. **Stop loop** is available in both workspaces.
- For a live hardware pass, play a sampled chord, toggle sustain, and switch sounds while keys are held. On Drum Pads, trigger two physical pads together, record them, and play the loop. In Lessons, hold a MIDI chord together and complete a rhythm exercise. Confirm speaker playback and release behavior on the actual laptop.

Sample provenance and licensing are in `smart-piano-web/dist/samples/ASSET-LICENSE.md`. Regenerate the deterministic WAVs with `py smart-piano-web/tools/generate-samples.py`.

## Connect the ESP32

Plug in the ESP32 with a USB data cable and close Arduino Serial Monitor or any other app using the port. Click **Connect ESP32** and select the board's port. The browser generates audio through the laptop. **Disconnect USB** releases the port.

For a fresh install, open the Arduino sketch and verify the board and actual button wiring before flashing. The target is ESP32 Dev Module (esp32:esp32:esp32). The firmware sends newline-terminated note events at 115200 baud with active-low inputs and 25 ms of per-key debounce. Audio plays through the laptop.

## Wire the 13 keys

Use normally open buttons. Connect one terminal of each button to its GPIO and the other to a shared ESP32 GND. A released key reads HIGH and a pressed key reads LOW.

| Note | GPIO | Pull-up |
| --- | ---: | --- |
| C4 | 4 | Internal |
| C#4 | 13 | Internal |
| D4 | 12 | Internal after boot |
| D#4 | 14 | Internal |
| E4 | 27 | Internal |
| F4 | 26 | Internal |
| F#4 | 25 | Internal |
| G4 | 19 | Internal |
| G#4 | 32 | Internal |
| A4 | 18 | Internal |
| A#4 | 21 | Internal |
| B4 | 23 | Internal |
| C5 | 22 | Internal |

The packaged sketch assigns A4 to GPIO18. The dashboard reference and earlier documented wiring list GPIO15. Inspect the real wiring and installed firmware before changing either. The browser reads the note name over USB.

GPIO12 is sampled at power-up and reset to select the flash supply voltage. On the intended ESP32-WROOM-32 board, pulling it HIGH at reset can select 1.8 V and prevent boot. Keep D4 released during startup tests and leave GPIO12 free of external pull-ups. The sketch enables its internal pull-up in `setup()` after boot. [Espressif boot strapping guidance](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/peripherals/sd_pullup_requirements.html)

The sketch assigns 13 unique GPIOs. Verify the module marking and trace the actual button wiring before adding or moving any leads. Reserve UART0 GPIO1/GPIO3 for the USB-to-UART bridge on the intended DevKitC-style board. Keep flash pins GPIO6–GPIO11 clear. Availability of GPIO16/GPIO17 depends on the module and its memory configuration. Input-only GPIO34/GPIO35/GPIO36/GPIO39 lack internal pull-ups and would require external pull-ups for this wiring style. [Espressif GPIO reference](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/peripherals/gpio.html) · [Espressif DevKitC user guide](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/hw-reference/esp32/get-started-devkitc.html)

## Diagnose the physical keys

1. Disconnect the browser from USB and open Serial Monitor at 115200 baud. Reset the board with all buttons released. Expect `SMART_PIANO_READY` and no note events until you press a button.
2. Press and release each key in the wiring table. Expect one `NOTE_ON:<note>` on press and one `NOTE_OFF:<note>` on release, with the exact note from that row. The packaged sketch uses G4 on GPIO19, A4 on GPIO18, and A#4 on GPIO21. If A4 is silent or triggers at rest, verify the installed sketch and wiring, then check that the wired A4 pin measures about 3.3 V released and about 0 V pressed.
3. Close Serial Monitor and connect through **Connect ESP32**. Open **USB serial debug** and check that the byte count increases and that both raw event lines appear per key. A zero count means the browser has opened the port but received no data. Check the highlighted key, laptop sound and ESP32 source in Activity. Try a lesson with the physical keys, then try the on-screen keys and keyboard shortcuts.
4. Hold two keys after startup, release them separately, then unplug USB while holding a key. Verify the highlights and sound clear on release or disconnect. Reconnect with all keys released and try again.

The sketch uses the state it samples at startup as its baseline. A key held through startup can send a release without a corresponding press. Release and press it again after startup to test it.

## Development foundation

- `Smart_Piano_13/Smart_Piano_13.ino` owns the physical pin assignments, debounce and serial output. Leave G3 and F5 unassigned until the exact module, available header pins and wiring are confirmed. Once verified, extend the sketch and browser key catalog together and keep the same wire format.
- `smart-piano-web/dist/index.html` loads Smart Piano Studio. The previous `studio.html` URL redirects there. `notes.js` defines the current keyboard and calculates pitch from the note name, so adding notes does not shift existing pitches. `serial-protocol.js` validates events against the active notes. `piano.js` owns the port lifecycle and routes USB, pointer and keyboard input through the same play and release functions.
- `song-sequence.js` defines the importer-to-player contract through `createSequence(notes, endMs)`. Importers supply `{ pitch, startMs, durationMs }` note events using MIDI pitch numbers and absolute milliseconds. The result includes ordered notes, rests, and total duration. `midi-import.js` provides timed events and source tempo metadata. A future optional MP3 transcription adapter could return a candidate sequence for review through the same editor, range check, and explicit transposition flow. No transcription engine is included.
- `song-library.js` coordinates the editor and library, `song-storage.js` manages IndexedDB, and `piano-roll.js` draws the preview. `follow-the-note.js` receives the same timeline for physical-key lessons. `piano.js` schedules playback through the same Web Audio master volume and mute used by the live piano. The existing `smart-piano:` storage keys remain in use for the built-in exercises and preferences.
- `web-serial.js` owns the USB connection lifecycle and `serial-protocol.js` handles line framing and note messages. `notes.js` maps active protocol keys to MIDI numbers, and `scales.js` checks sounding pitch classes. `audio-engine.js` manages live and scheduled voices. `instruments.js` defines sampled instruments and percussion mappings, `drum-mode.js` handles the drum grid and transport, and `practice-sections.js` groups song onsets and calculates practical keyboard ranges.
