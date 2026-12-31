/**
 * The draft of the writer (R36): it opens from the score file of the song or from the draft
 * kept in this browser, is saved a moment after each change, and in the end becomes the score
 * of the song, of a copy of it, or is discarded.
 */
import * as alphaTab from "@coderline/alphatab";
import { computed, reactive, type Ref, ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import { notify } from "@kyvg/vue3-notification";
import { generalError } from "@/app/app.ts";
import { APP_NAME } from "@/shared/brand.ts";
import { saveFile } from "@/shared/download.ts";
import { inspectScore, replaceScore } from "../../library/import-tab.ts";
import { duplicateSong, library } from "../../library/library.ts";
import { deleteDraft, type Draft, draftKey, listDrafts, packJson, saveDraft, unpackJson } from "../drafts.ts";
import type { History } from "../history.ts";
import * as ops from "../score-ops.ts";
import type { Place, Selection } from "../score-ops.ts";

type Score = alphaTab.model.Score;
export type SaveState = "unchanged" | "pending" | "saving" | "saved" | "failed";

/** The score being written, and its JSON as the history and the draft keep it */
export interface DraftDoc {
    score: Score | null;
    json: string;
}

/** Wait after a change before saving, in ms: a run of keys is saved once */
const SAVE_DELAY = 700;

const when = (iso: string) => new Date(iso).toLocaleString();

export function useDraft(o: {
    songId: string;
    settings: alphaTab.Settings;
    doc: DraftDoc;
    history: History<Selection>;
    selection: Ref<Selection>;
    /** The track the view shows */
    track: () => number;
    version: Ref<number>;
    busy: Ref<boolean>;
    say: (text: string, error?: boolean) => void;
    render: () => void;
    afterChange: (save?: boolean) => void;
}) {
    const { songId: id, settings, doc } = o;
    const router = useRouter();
    const loading = ref(true);
    const loadError = ref("");
    const song = reactive({ title: "", scoreKey: "", filename: "" });
    /** The file the draft started from, as it was settled */
    const base = reactive({ key: "", filename: "", json: "" });
    /** Drafts made on earlier score files of the song */
    const otherDrafts = shallowRef<Draft[]>([]);
    const recovered = ref("");
    const saveState = ref<SaveState>("unchanged");
    const saveError = ref("");
    const savedAt = ref("");
    let saveTimer: ReturnType<typeof setTimeout> | undefined;

    const changed = computed(() => {
        o.version.value;
        return !!doc.json && doc.json !== base.json;
    });
    const onOtherBase = computed(() => !!base.key && base.key !== song.scoreKey);
    const saveLabel = computed(() => {
        switch (saveState.value) {
            case "unchanged":
                return onOtherBase.value ? "Draft of an earlier file" : "No changes";
            case "pending":
                return "Not saved yet";
            case "saving":
                return "Saving…";
            case "failed":
                return "Not saved";
        }
        const time = savedAt.value && new Date(savedAt.value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return time ? `Draft saved at ${time}` : "Draft saved";
    });

    async function openDraft(draft: Draft) {
        doc.json = await unpackJson(draft.score);
        doc.score = alphaTab.model.JsonConverter.jsonToScore(doc.json, settings);
        savedAt.value = draft.savedAt;
        saveState.value = "saved";
    }

    /** The score file of the song, and the draft made on it if there is one */
    async function load() {
        try {
            const { data, files } = await library.loadSong(id);
            const { key, filename } = data.score;
            Object.assign(song, { title: data.title, scoreKey: key, filename });
            document.title = `Write · ${data.title} – ${APP_NAME}`;
            const bytes = new Uint8Array(await files.get(key)!.arrayBuffer());
            const settled = ops.settle(alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes, settings), settings);
            Object.assign(base, { key, filename, json: settled.json });
            doc.score = settled.score;
            doc.json = settled.json;

            const drafts = await listDrafts(id);
            const mine = drafts.find((draft) => draft.base === key);
            otherDrafts.value = drafts.filter((draft) => draft !== mine);
            const score = doc.score;
            const wanted = o.track();
            const track = score.tracks[wanted] ? wanted : Math.max(score.tracks.findIndex((item) => ops.stringCount(item.staves[0]) > 0), 0);
            let start: Place = { track, staff: 0, voice: 0, bar: 0, beat: 0, string: 1 };
            if (mine) {
                await openDraft(mine);
                start = { ...((mine.place as Place) ?? start), track };
                recovered.value = `Draft recovered from ${when(mine.savedAt)}`;
            }
            o.selection.value = { place: ops.clampPlace(doc.score!, start), anchor: null };
            loading.value = false;
            o.version.value++;
            o.render();
        } catch (e) {
            loadError.value = e instanceof Error ? e.message : String(e);
            loading.value = false;
        }
    }

    /** A draft made on an earlier score file, to go on with it. The current draft stays saved. */
    async function openOther(draft: Draft) {
        await flush();
        const current = base.json;
        try {
            await openDraft(draft);
        } catch (e) {
            return generalError(e);
        }
        // This browser has no copy of that earlier file: the draft is compared with itself
        Object.assign(base, { key: draft.base, filename: draft.baseFilename, json: draft.base === song.scoreKey ? current : "" });
        otherDrafts.value = (await listDrafts(id)).filter((item) => item.key !== draft.key);
        o.history.clear();
        o.selection.value = { place: ops.clampPlace(doc.score!, (draft.place as Place) ?? o.selection.value.place), anchor: null };
        recovered.value = `Editing a draft of ${draft.baseFilename}, saved ${when(draft.savedAt)}. The song now has another score file.`;
        o.afterChange(false);
    }

    function scheduleSave() {
        saveState.value = "pending";
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, SAVE_DELAY);
    }

    async function save(): Promise<boolean> {
        clearTimeout(saveTimer);
        saveTimer = undefined;
        if (!doc.score) return true;
        saveState.value = "saving";
        try {
            if (!changed.value && base.json) {
                // Back to the file as it is: no draft to keep
                await deleteDraft(draftKey(id, base.key));
                saveState.value = "unchanged";
                return true;
            }
            const place = JSON.parse(JSON.stringify(o.selection.value.place));
            const saved = await saveDraft({ song: id, base: base.key, baseFilename: base.filename, score: await packJson(doc.json), place });
            savedAt.value = saved.savedAt;
            // A change made while it was written is saved next
            saveState.value = saveTimer ? "pending" : "saved";
            saveError.value = "";
            return true;
        } catch (e) {
            saveState.value = "failed";
            saveError.value = e instanceof Error ? e.message : String(e);
            return false;
        }
    }

    /** Save now what waits to be saved */
    async function flush(): Promise<boolean> {
        return saveState.value === "pending" || saveState.value === "failed" ? await save() : true;
    }

    const gpBytes = (score: Score) => new alphaTab.exporter.Gp7Exporter().export(score, settings) as Uint8Array<ArrayBuffer>;
    const draftFilename = () => song.filename.replace(/\.[^.]+$/, "") + ".gp";

    function download() {
        if (doc.score) saveFile(new Blob([gpBytes(doc.score)]), draftFilename());
    }

    async function downloadOther(draft: Draft) {
        try {
            const other = alphaTab.model.JsonConverter.jsonToScore(await unpackJson(draft.score), settings);
            saveFile(new Blob([gpBytes(other)]), draft.baseFilename.replace(/\.[^.]+$/, "") + " (draft).gp");
        } catch (e) {
            generalError(e);
        }
    }

    async function downloadOriginal() {
        const { data, files } = await library.loadSong(id);
        saveFile(files.get(data.score.key)!, data.score.filename);
    }

    /** The draft becomes the score of this song, or of a copy of it (F17) */
    async function apply(copy: boolean) {
        if (!doc.score) return;
        o.busy.value = true;
        try {
            const file = new File([gpBytes(doc.score)], draftFilename());
            const target = copy ? await duplicateSong(id) : id;
            const { pending: waiting } = await replaceScore(target, file, await inspectScore(file), "edited");
            await deleteDraft(draftKey(id, base.key));
            const extra = !waiting ? "" : waiting === 1 ? " 1 cue or pattern waits for a new place in rehearsal." : ` ${waiting} cues and patterns wait for a new place in rehearsal.`;
            if (copy) {
                notify({ type: "success", text: `Saved as a new arrangement.${extra}` });
                o.history.clear();
                await router.push(`/tab/${target}/write`);
                return;
            }
            const { data } = await library.loadSong(id);
            Object.assign(song, { scoreKey: data.score.key, filename: data.score.filename });
            Object.assign(base, { key: data.score.key, filename: data.score.filename, json: doc.json });
            saveState.value = "unchanged";
            recovered.value = "";
            notify({ type: "success", text: `The draft is now the score of this song.${extra}` });
            o.version.value++;
        } catch (e) {
            generalError(e);
        } finally {
            o.busy.value = false;
        }
    }

    /** Back to the score file of the song */
    async function discard() {
        clearTimeout(saveTimer);
        try {
            await deleteDraft(draftKey(id, base.key));
        } catch (e) {
            return generalError(e);
        }
        o.history.clear();
        recovered.value = "";
        saveState.value = "unchanged";
        loading.value = true;
        await load();
        o.say("Draft discarded. The score is the file of the song");
    }

    async function discardOther(draft: Draft) {
        if (!confirm(`Discard the draft of ${draft.baseFilename} saved ${when(draft.savedAt)}? It cannot be recovered.`)) return;
        await deleteDraft(draft.key).catch(generalError);
        otherDrafts.value = otherDrafts.value.filter((item) => item.key !== draft.key);
    }

    /** Closing the page with changes not written yet: they are written, and the browser asks */
    function beforeUnload(e: BeforeUnloadEvent) {
        if (saveState.value === "pending" || saveState.value === "saving" || saveState.value === "failed") {
            save();
            e.preventDefault();
        }
    }

    /** Before leaving the writer: true when the draft is safe, or the musician leaves anyway */
    async function confirmLeave(): Promise<boolean> {
        if (await flush()) return true;
        return confirm(`The draft could not be saved (${saveError.value}). Leave anyway and lose the last changes? Download a copy first to keep them.`);
    }

    /** Leaving: what waits is saved */
    function close() {
        clearTimeout(saveTimer);
        if (saveState.value === "pending") save();
    }

    return {
        loading,
        loadError,
        base,
        otherDrafts,
        recovered,
        saveState,
        changed,
        onOtherBase,
        saveLabel,
        load,
        openOther,
        scheduleSave,
        save,
        download,
        downloadOther,
        downloadOriginal,
        apply,
        discard,
        discardOther,
        beforeUnload,
        confirmLeave,
        close,
    };
}
