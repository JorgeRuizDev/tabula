// What the parts of the app that keep files in Cache Storage (the voice, what was heard, the migration)
// do the same way. Opening a cache creates it, so asking about one that is not there must not open it.

/** Cache Storage exists here: not in Deno, nor on pages that are not secure */
export const hasCaches = (): boolean => typeof caches !== "undefined";

/** The cache, only if it is there */
export async function existingCache(name: string): Promise<Cache | null> {
    return hasCaches() && await caches.has(name) ? caches.open(name) : null;
}

/** The bytes that a cache keeps, of the addresses that `isCounted` accepts */
export async function cacheBytes(name: string, isCounted: (url: string) => boolean = () => true): Promise<number> {
    const cache = await existingCache(name);
    if (!cache) return 0;
    let bytes = 0;
    for (const request of await cache.keys()) {
        if (isCounted(request.url)) bytes += (await (await cache.match(request))?.blob())?.size ?? 0;
    }
    return bytes;
}
