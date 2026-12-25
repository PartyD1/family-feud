/** Minimal key–value store for the host's own sound files, which are too large for localStorage. */
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('parivaar-sounds', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = work(db.transaction('files', mode).objectStore('files'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

export const putFile = (key: string, file: Blob) => run('readwrite', (s) => s.put(file, key));
export const getFile = (key: string) => run<Blob | undefined>('readonly', (s) => s.get(key) as IDBRequest<Blob | undefined>);
export const deleteFile = (key: string) => run('readwrite', (s) => s.delete(key));
export const listFiles = () => run('readonly', (s) => s.getAllKeys()).then((keys) => keys.map(String));
