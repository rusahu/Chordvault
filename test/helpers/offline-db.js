/* global window, indexedDB */
function installOfflineReader(context) {
  return context.addInitScript(() => {
    const read = (store, query) => new Promise((resolve, reject) => {
      const open = indexedDB.open('chordvault-offline');
      // A test must never create the database it expects the app to have populated.
      open.onupgradeneeded = () => open.transaction.abort();
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction(store, 'readonly');
          const request = query(tx.objectStore(store));
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (error) {
          reject(error);
        } finally {
          db.close();
        }
      };
    });

    window.readOfflineRecord = (store, key) => read(store, table => table.get(key));
    window.countOfflineRecords = store => read(store, table => table.count());
  });
}

module.exports = { installOfflineReader };
