import type { DataOperation, StoredRecord, SyncConflict } from "./types";

export interface Snapshot {
  generation: number;
  records: Record<string, StoredRecord>;
  queue: DataOperation[];
  conflicts: SyncConflict[];
  timerRevision: number;
}

export const emptySnapshot: Snapshot = {
  generation: 0,
  records: {},
  queue: [],
  conflicts: [],
  timerRevision: 0,
};

const storeName = "accounts";
let connection: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("myplanner-sync", 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          connection = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

// A read-modify-write transaction prevents two tabs from dropping one another's edits.
export async function accountSnapshot(userId: string, update?: (snapshot: Snapshot) => Snapshot): Promise<Snapshot> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, update ? "readwrite" : "readonly");
    const store = transaction.objectStore(storeName);
    const request = store.get(userId);
    let result = emptySnapshot;
    request.onsuccess = () => {
      const snapshot: Snapshot = request.result ?? emptySnapshot;
      try {
        result = update?.(snapshot) ?? snapshot;
        if (result !== snapshot) {
          result = { ...result, generation: snapshot.generation + 1 };
          store.put(result, userId);
        }
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error("ذخیرهٔ محلی انجام نشد."));
  });
}
