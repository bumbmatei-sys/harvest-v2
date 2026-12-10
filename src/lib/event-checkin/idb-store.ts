import type { QueueScope, QueueStore, SealedRow } from "./queue";

/** IndexedDB store for the sealed check-in queue. Two object stores: "meta" (the non-extractable key and the person/ministry scope) and "actions" (sealed rows). */
export const CHECKIN_DB = "harvest-checkin";
const VERSION = 1;

function promised<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(CHECKIN_DB, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
      if (!db.objectStoreNames.contains("actions")) db.createObjectStore("actions", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("BLOCKED"));
  });
}

export function idbStore(): QueueStore {
  let db: Promise<IDBDatabase> | null = null;
  const handle = () => (db ??= openDb().then((value) => { value.onversionchange = () => { value.close(); db = null; }; return value; }));
  async function run<T>(name: "meta" | "actions", mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
    const tx = (await handle()).transaction(name, mode);
    const result = await promised(work(tx.objectStore(name)));
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); if (mode === "readonly") resolve(); });
    return result;
  }
  return {
    async getKey() { return (await run<CryptoKey | undefined>("meta", "readonly", (s) => s.get("key"))) ?? null; },
    async putKey(key) { await run("meta", "readwrite", (s) => s.put(key, "key")); },
    async getScope() { return (await run<QueueScope | undefined>("meta", "readonly", (s) => s.get("scope"))) ?? null; },
    async putScope(scope) { await run("meta", "readwrite", (s) => s.put(scope, "scope")); },
    async rows() { return run<SealedRow[]>("actions", "readonly", (s) => s.getAll()); },
    async putRow(row) { await run("actions", "readwrite", (s) => s.put(row)); },
    async deleteRow(id) { await run("actions", "readwrite", (s) => s.delete(id)); },
    async wipe() {
      const open = await handle();
      const tx = open.transaction(["meta", "actions"], "readwrite");
      tx.objectStore("meta").clear(); tx.objectStore("actions").clear();
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    },
  };
}

/** Deletes the whole device store (sign-out). Never throws: a browser without IndexedDB has nothing to delete. */
export async function deleteCheckInDevice() {
  try {
    if (typeof indexedDB === "undefined") return;
    await new Promise<void>((resolve) => { const request = indexedDB.deleteDatabase(CHECKIN_DB); request.onsuccess = request.onerror = request.onblocked = () => resolve(); });
  } catch { /* nothing stored */ }
}

/**
 * Ministry switch: when the device holds check-ins for another ministry, the store is deleted. A browser that cannot list its databases
 * is checked by opening only when the store already exists; nothing is created here.
 */
export async function clearCheckInsForOtherMinistry(tenantId: string) {
  try {
    if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return;
    if (!(await indexedDB.databases()).some((item) => item.name === CHECKIN_DB)) return;
    const scope = await idbStore().getScope();
    if (scope && scope.tenantId !== tenantId) await deleteCheckInDevice();
  } catch { /* leave it; the queue itself refuses rows of another scope */ }
}
