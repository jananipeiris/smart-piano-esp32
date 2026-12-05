import { songOperation } from './song-storage.js';

export function openRecordingLibrary() {
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('smart-piano-recordings', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recordings', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other Studio tabs and reload to open Recordings.'));
  });
  return (mode, action) => songOperation(database, 'recordings', mode, tx => action(tx.objectStore('recordings')));
}
