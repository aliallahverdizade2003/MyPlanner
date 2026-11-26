import type { TimerSnapshot } from "./types";

function openCache() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("myplanner-time", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readTimerCache(user: string): Promise<TimerSnapshot | undefined> {
  const db = await openCache();
  try {
    return await new Promise<TimerSnapshot | undefined>((resolve, reject) => {
      const request = db.transaction("accounts").objectStore("accounts").get(user);
      request.onsuccess = () => resolve(request.result as TimerSnapshot | undefined);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function writeTimerCache(user: string, snapshot: TimerSnapshot) {
  const db = await openCache();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("accounts", "readwrite");
      transaction.objectStore("accounts").put(snapshot, user);
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}
