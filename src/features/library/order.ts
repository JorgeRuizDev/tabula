/// <reference lib="dom" />
/** The songs as the library showed them last, to go from one to the next while rehearsing. */
export interface Order {
    /** View of the library they come from */
    path: string;
    ids: string[];
}

const KEY = "library:order";

export function saveOrder(order: Order): void {
    sessionStorage.setItem(KEY, JSON.stringify(order));
}

export function readOrder(): Order {
    try {
        const { path, ids } = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
        if (typeof path === "string" && Array.isArray(ids)) {
            return { path, ids };
        }
    } catch {
        // As if there was none
    }
    return { path: "/", ids: [] };
}

/** The neighbors of a song. Undefined at the ends and for a song that was not shown. */
export function neighbors({ ids }: Order, id: string): { previous?: string; next?: string } {
    const i = ids.indexOf(id);
    return i < 0 ? {} : { previous: ids[i - 1], next: ids[i + 1] };
}

/** Open the library with a search, and nothing else filtered. */
export function searchLibrary(query: string): void {
    sessionStorage.setItem("library:/", JSON.stringify({ query }));
}
