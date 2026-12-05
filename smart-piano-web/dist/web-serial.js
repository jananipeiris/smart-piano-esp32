import { SERIAL_BAUD_RATE, createSerialLineReader, parseNoteLine } from './serial-protocol.js?v=usb-input';

export function setupWebSerial(serial, { renderUsb, renderDebug, enableAudio, onNote, onUnparsed, releaseUsbNotes }) {
  let usbSession;

  async function toggle() {
    if (usbSession) {
      const { reader, stopping } = usbSession;
      if (!reader || stopping) return;
      usbSession.stopping = true;
      renderUsb('Disconnecting', 'Closing the USB connection.', 'Disconnecting…', true);
      await reader.cancel().catch(() => {});
      return;
    }

    const session = { reader: undefined, stopping: false };
    usbSession = session;
    renderUsb('Connecting', 'Select your ESP32 in the USB port picker.', 'Connecting…', true);
    let port;
    let opened = false;
    let detail = 'Connect your ESP32 to play from the hardware keys.';
    try {
      // Request audio during the click, but let serial open even if audio is suspended.
      enableAudio().catch(() => {});
      port = await serial.requestPort();
      await port.open({ baudRate: SERIAL_BAUD_RATE });
      opened = true;
      const reader = port.readable.getReader();
      session.reader = reader;
      const recentLines = [];
      let byteCount = 0;
      renderDebug(0, '');
      const readLines = createSerialLineReader(line => {
        recentLines.push(line ?? '[Overlong line discarded]');
        if (recentLines.length > 30) recentLines.shift();
        if (line === 'Smart Piano 13-key ready') releaseUsbNotes();
        const event = line === null ? null : parseNoteLine(line);
        if (!event) { onUnparsed?.(line ?? '[Overlong line discarded]'); return; }
        onNote(event, line);
      });
      renderUsb('Connected', 'Waiting for serial bytes. Press a piano key.', 'Disconnect USB');
      while (true) {
        const { value, done } = await reader.read();
        if (done || session.stopping) break;
        if (!value?.byteLength) continue;
        if (!byteCount) renderUsb('Connected', 'Receiving ESP32 serial data.', 'Disconnect USB');
        byteCount += value.byteLength;
        readLines(value);
        renderDebug(byteCount, recentLines.join('\n'));
      }
      if (!session.stopping) detail = 'USB connection closed. Reconnect your ESP32 to continue.';
    } catch (error) {
      if (!session.stopping && error.name !== 'NotFoundError') {
        detail = opened
          ? 'USB connection lost. Reconnect your ESP32 to continue.'
          : 'Connection failed. Check the USB cable and close Arduino Serial Monitor.';
      }
    } finally {
      session.stopping = true;
      session.reader?.releaseLock();
      releaseUsbNotes();
      if (opened) await port.close().catch(() => {});
      usbSession = undefined;
      renderUsb('Disconnected', detail, 'Connect ESP32');
    }
  }

  renderUsb('Disconnected', 'Connect your ESP32 to play from the hardware keys.', 'Connect ESP32');
  if (!serial) {
    renderUsb('Disconnected', 'USB requires desktop Chrome or Edge on localhost or HTTPS.', 'USB unavailable', true);
  }
  return toggle;
}
