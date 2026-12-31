// What every IndexedDB of the app needs: waiting for a request, opening with an upgrade, and a
// transaction that saves all of it or nothing.

/** The result of a request, or its error */
export function request<T>(pending: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        pending.onsuccess = () => resolve(pending.result);
        pending.onerror = () => reject(pending.error);
    });
}

export interface OpenOptions {
    version: number;
    /** Creates what a version before `oldVersion + 1` did not have */
    upgrade(db: IDBDatabase, oldVersion: number): void;
    /** Shown when another window keeps the old version open */
    blocked?: string;
}

/** Opens a database. Another window with a newer version of the app may close it to upgrade it. */
export function openDatabase(name: string, { version, upgrade, blocked }: OpenOptions): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const opening = indexedDB.open(name, version);
        opening.onupgradeneeded = ({ oldVersion }) => upgrade(opening.result, oldVersion);
        opening.onsuccess = () => {
            opening.result.onversionchange = () => opening.result.close();
            resolve(opening.result);
        };
        opening.onblocked = () => reject(new Error(blocked ?? `Close the other windows of the app and reload to update ${name}`));
        opening.onerror = () => reject(opening.error);
    });
}

/**
 * Runs an action over some stores in one transaction: all of it is saved or, if anything fails, nothing
 * is. The action may only wait for requests of the transaction, or it would end before the action does.
 */
export async function transaction<S extends string, T>(db: IDBDatabase, names: readonly S[], mode: IDBTransactionMode, action: (stores: Record<S, IDBObjectStore>) => T | Promise<T>): Promise<T> {
    const tx = db.transaction(names, mode);
    const done = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error("Nothing was saved"));
    });
    // Waited for below; this only keeps an abort from being reported twice
    done.catch(() => {});
    const stores = Object.fromEntries(names.map((name) => [name, tx.objectStore(name)])) as Record<S, IDBObjectStore>;
    try {
        const result = await action(stores);
        await done;
        return result;
    } catch (error) {
        try {
            tx.abort();
        } catch {
            // It had already ended
        }
        throw error;
    }
}
