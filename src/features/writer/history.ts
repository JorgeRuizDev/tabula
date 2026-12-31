/**
 * Undo and redo of whole operations (R35). Each step keeps the full score as JSON and the
 * selection it had, so undoing gives back the exact state, cursor included.
 *
 * A score can take megabytes as JSON. The latest steps stay as text, the older ones are
 * compressed in the background and the oldest are dropped past a memory budget.
 */

export interface State<S> {
    json: string;
    selection: S;
}

interface Entry<S> {
    label: string;
    selection: S;
    data: string | Promise<Blob>;
    bytes: number;
}

/** Steps kept as plain text, quick to restore */
const PLAIN = 3;
/** About what the history may take in memory */
const BUDGET = 150 * 1024 * 1024;
/** Most steps kept, whatever their size */
const MAX_STEPS = 500;

async function compress(text: string): Promise<Blob> {
    return await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

async function expand(data: string | Promise<Blob>): Promise<string> {
    if (typeof data === "string") return data;
    return await new Response((await data).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

export class History<S> {
    private undoStack: Entry<S>[] = [];
    private redoStack: Entry<S>[] = [];

    get canUndo() {
        return this.undoStack.length > 0;
    }

    get canRedo() {
        return this.redoStack.length > 0;
    }

    get undoLabel() {
        return this.undoStack.at(-1)?.label ?? "";
    }

    get redoLabel() {
        return this.redoStack.at(-1)?.label ?? "";
    }

    /**
     * Record the state before an operation. With `merge` the operation joins the previous
     * one (the second digit of a fret), so one undo takes both away.
     */
    record(before: State<S>, label: string, merge = false) {
        this.redoStack = [];
        if (merge && this.undoStack.length) {
            this.undoStack.at(-1)!.label = label;
            return;
        }
        this.undoStack.push(this.entry(before, label));
        this.trim();
    }

    /** The state to go back to. `current` is kept to redo. */
    async undo(current: State<S>): Promise<State<S> | null> {
        return await this.move(this.undoStack, this.redoStack, current);
    }

    async redo(current: State<S>): Promise<State<S> | null> {
        return await this.move(this.redoStack, this.undoStack, current);
    }

    clear() {
        this.undoStack = [];
        this.redoStack = [];
    }

    private async move(from: Entry<S>[], to: Entry<S>[], current: State<S>): Promise<State<S> | null> {
        const entry = from.pop();
        if (!entry) return null;
        const json = await expand(entry.data);
        to.push(this.entry(current, entry.label));
        this.trim();
        return { json, selection: entry.selection };
    }

    private entry(state: State<S>, label: string): Entry<S> {
        return { label, selection: state.selection, data: state.json, bytes: state.json.length };
    }

    private trim() {
        for (const stack of [this.undoStack, this.redoStack]) {
            // The older ones, compressed
            for (const entry of stack.slice(0, -PLAIN)) {
                if (typeof entry.data !== "string") continue;
                const text = entry.data;
                entry.data = compress(text);
                entry.data.then((blob) => entry.bytes = blob.size, () => entry.data = text);
            }
        }
        const total = () => [...this.undoStack, ...this.redoStack].reduce((sum, entry) => sum + entry.bytes, 0);
        while (this.undoStack.length > 1 && (this.undoStack.length > MAX_STEPS || total() > BUDGET)) this.undoStack.shift();
    }
}
