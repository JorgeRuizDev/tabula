import type { Clip, GpcChanges } from "../library/files.ts";

export const sections = ["youtube", "cues", "pitch", "strumming"] as const;
export type Section = typeof sections[number];

export function editorSection(id: string, query: unknown): Section {
    const key = `tab-${id}-editor-section`;
    const section = sections.find((item) => item === query) ?? sections.find((item) => item === localStorage.getItem(key)) ?? "youtube";
    localStorage.setItem(key, section);
    return section;
}

interface Version {
    date: Date;
    data: GpcChanges;
    clips: Map<string, Clip>;
}

// Snapshots share unmodified arrays. The panels replace changed records instead of editing them in place.
export class EditorSession {
    private static versions = new Map<string, Version[]>();
    readonly versions: Version[];
    saved: GpcChanges;
    draft: GpcChanges;
    undo: GpcChanges[] = [];
    redo: GpcChanges[] = [];

    constructor(id: string, data: GpcChanges) {
        this.saved = data;
        this.draft = data;
        this.versions = EditorSession.versions.get(id) ?? [];
        EditorSession.versions.set(id, this.versions);
    }

    get dirty() {
        return JSON.stringify(this.saved) !== JSON.stringify(this.draft);
    }

    change(changes: Partial<GpcChanges>) {
        const next = { ...this.draft, ...changes };
        if (JSON.stringify(next) === JSON.stringify(this.draft)) return;
        this.undo.push(this.draft);
        this.draft = next;
        this.redo = [];
    }

    step(back: boolean) {
        const previous = (back ? this.undo : this.redo).pop();
        if (!previous) return;
        (back ? this.redo : this.undo).push(this.draft);
        this.draft = previous;
    }

    reset(data = this.saved) {
        this.draft = data;
        this.undo = [];
        this.redo = [];
    }

    savedVersion(clips: Map<string, Clip>) {
        this.saved = this.draft;
        const recordings = new Map<string, Clip>();
        for (const { clip } of this.saved.cues) {
            if (clip) recordings.set(clip, clips.get(clip)!);
        }
        this.versions.unshift({ date: new Date(), data: this.saved, clips: recordings });
    }
}
