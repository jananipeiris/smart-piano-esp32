export function openSongLibrary(onBlocked) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('smart-piano-song-library', 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore('songs', { keyPath: 'id' });
        request.result.createObjectStore('scores', { keyPath: 'id' });
      }
      const practice = request.result.createObjectStore('practice', { keyPath: 'key' });
      practice.createIndex('song', 'id');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => onBlocked?.();
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

export function clearSongPractice(transaction, id) {
  const store = transaction.objectStore('practice');
  const request = store.index('song').openKeyCursor(IDBKeyRange.only(id));
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    store.delete(cursor.primaryKey);
    cursor.continue();
  };
}

export async function songOperation(database, stores, mode, action) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(stores, mode);
    const request = action(transaction);
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error ?? new Error('The library change was cancelled.'));
  });
}
