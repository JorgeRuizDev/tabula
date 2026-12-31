/**
 * The writing bar and the favorites column share this: the rows shown, the names beside the
 * icons, the favorite buttons, the menu of a right click and the button being dragged. What the
 * musician chooses is kept in this browser.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, type Ref, ref } from "vue";
import { actionById, keyLabel, keysOf } from "../actions.ts";
import { DEFAULT_FAVORITES, DEFAULT_ROWS, TOOL_ROWS, type ToolButton, toolButton } from "../toolbar.ts";

const ROWS_KEY = "tabula:writer-rows";
const LABELS_KEY = "tabula:writer-labels";
const FAVORITES_KEY = "tabula:writer-favorites";
const DRAG_TYPE = "application/x-tabula-action";

/** A saved list of ids, keeping only the known ones; the defaults when there is none */
function savedList(key: string, known: (id: string) => boolean, defaults: readonly string[]): string[] {
    try {
        const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        if (Array.isArray(saved)) return saved.filter((id) => typeof id === "string" && known(id));
    } catch {
        // Written by an older version: the defaults
    }
    return [...defaults];
}

export function useWriterTools(options: { run: (id: string) => void; say: (text: string) => void; invertDuration: Ref<boolean> }) {
    const shownRows = ref(savedList(ROWS_KEY, (id) => TOOL_ROWS.some((row) => row.id === id), DEFAULT_ROWS));
    const showLabels = ref(localStorage.getItem(LABELS_KEY) !== "off");
    const favorites = ref(savedList(FAVORITES_KEY, (id) => !!toolButton(id), DEFAULT_FAVORITES));
    const favoriteButtons = computed(() => favorites.value.map((id) => toolButton(id)!));
    /** The menu of a right click on a button */
    const menu = ref<{ x: number; y: number; id: string } | null>(null);
    const dragging = ref<{ id: string; fromFavorites: boolean } | null>(null);
    /** Where a dragged button would go among the favorites */
    const dropAt = ref<number | null>(null);

    /** Each row goes on and off by itself, and the rows keep the order of the bar */
    function toggleRow(id: string) {
        const on = new Set(shownRows.value);
        if (on.has(id)) on.delete(id);
        else on.add(id);
        shownRows.value = TOOL_ROWS.map((row) => row.id).filter((row) => on.has(row));
        localStorage.setItem(ROWS_KEY, JSON.stringify(shownRows.value));
    }

    function setLabels(on: boolean) {
        showLabels.value = on;
        localStorage.setItem(LABELS_KEY, on ? "on" : "off");
    }

    function setFavorite(id: string, on: boolean, at = favorites.value.length) {
        const others = favorites.value.filter((item) => item !== id);
        if (on) others.splice(Math.min(at, others.length), 0, id);
        favorites.value = others;
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(others));
        options.say(on ? `${actionById.get(id)?.label} is in the favorites` : "Taken out of the favorites");
    }

    /** What a button says under the pointer: its action and its first key */
    function title(button: ToolButton): string {
        const item = actionById.get(button.action);
        if (!item) return button.text;
        const key = keysOf(item, options.invertDuration.value)[0];
        return key ? `${item.label} (${keyLabel(key)})` : item.label;
    }

    function openMenu(e: MouseEvent, id: string) {
        e.preventDefault();
        menu.value = { x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - 60), id };
        nextTick(() => document.querySelector<HTMLElement>(".favorite-menu button")?.focus());
    }

    /** @returns whether there was a menu to close */
    function closeMenu(): boolean {
        const open = !!menu.value;
        menu.value = null;
        return open;
    }

    function closeMenuOutside(e: Event) {
        if (!(e.target as HTMLElement).closest?.(".favorite-menu")) menu.value = null;
    }

    /** A click on a button gives the focus back to the score, so that the keys go on writing */
    function click(e: MouseEvent, id: string) {
        (e.currentTarget as HTMLElement).blur();
        options.run(id);
    }

    /** The bars do not take the focus, but their buttons can still be dragged */
    function keepFocus(e: MouseEvent) {
        if (!(e.target as HTMLElement).closest("[draggable='true']")) e.preventDefault();
    }

    function dragStart(e: DragEvent, id: string, fromFavorites = false) {
        dragging.value = { id, fromFavorites };
        e.dataTransfer?.setData(DRAG_TYPE, id);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "copyMove";
    }

    function dragEnd(e: DragEvent) {
        // A favorite dropped away from the column leaves it
        if (dragging.value?.fromFavorites && e.dataTransfer?.dropEffect === "none") setFavorite(dragging.value.id, false);
        dragging.value = null;
        dropAt.value = null;
    }

    function dragOver(e: DragEvent) {
        if (!dragging.value) return;
        e.preventDefault();
        const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(".fav")];
        const before = buttons.findIndex((button) => {
            const box = button.getBoundingClientRect();
            return e.clientY < box.top + box.height / 2;
        });
        dropAt.value = before < 0 ? buttons.length : before;
        if (e.dataTransfer) e.dataTransfer.dropEffect = dragging.value.fromFavorites ? "move" : "copy";
    }

    function drop(e: DragEvent) {
        e.preventDefault();
        const id = e.dataTransfer?.getData(DRAG_TYPE) || dragging.value?.id;
        if (id && toolButton(id)) {
            let at = dropAt.value ?? favorites.value.length;
            // Moving down the column, its own place before goes away
            const from = favorites.value.indexOf(id);
            if (from >= 0 && from < at) at--;
            setFavorite(id, true, at);
        }
        // Dropped on the column: the end of the drag must not take it out
        if (dragging.value) dragging.value = { ...dragging.value, fromFavorites: false };
        dropAt.value = null;
    }

    onMounted(() => {
        window.addEventListener("pointerdown", closeMenuOutside);
        window.addEventListener("resize", closeMenu);
    });
    onBeforeUnmount(() => {
        window.removeEventListener("pointerdown", closeMenuOutside);
        window.removeEventListener("resize", closeMenu);
    });

    return reactive({
        shownRows,
        showLabels,
        favorites,
        favoriteButtons,
        menu,
        dragging,
        dropAt,
        toggleRow,
        setLabels,
        setFavorite,
        title,
        openMenu,
        closeMenu,
        click,
        keepFocus,
        dragStart,
        dragEnd,
        dragOver,
        drop,
    });
}

export type WriterTools = ReturnType<typeof useWriterTools>;
