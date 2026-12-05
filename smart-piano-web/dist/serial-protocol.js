import { notes } from './notes.js';

export const SERIAL_BAUD_RATE = 115200;
const supportedNotes = new Set(notes);
const MAX_LINE_LENGTH = 256;

export function createSerialLineReader(onLine) {
  const decoder = new TextDecoder();
  let pending = '';
  let overflow = false;

  return bytes => {
    const parts = decoder.decode(bytes, { stream: true }).split('\n');
    for (const [index, part] of parts.entries()) {
      if (!overflow) {
        if (pending.length + part.length <= MAX_LINE_LENGTH) pending += part;
        else overflow = true;
      }
      if (index === parts.length - 1) break;
      onLine(overflow ? null : pending.replace(/\r$/, ''));
      pending = '';
      overflow = false;
    }
  };
}

export function parseNoteLine(line) {
  const match = /^NOTE_(ON|OFF):([A-G]#?\d)$/.exec(line.trim());
  if (!match || !supportedNotes.has(match[2])) return null;
  return { type: match[1], note: match[2] };
}
