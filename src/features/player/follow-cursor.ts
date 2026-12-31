/**
 * Lets the musician scroll away while the music plays (R12). alphaTab would pull
 * the page back on the next system, so its scrolling is held until asked for.
 */
import type * as alphaTab from "@coderline/alphatab";

type BeatBounds = alphaTab.rendering.BeatBounds;

interface ScrollInternals {
    _defaultScrollHandler?: alphaTab.IScrollHandler;
    uiFacade: { getScrollContainer(): unknown; stopScrolling?(container: unknown): void };
}

const SCROLL_KEYS = ["PageUp", "PageDown", "Home", "End", "ArrowDown"];

export interface FollowCursor {
    readonly isFollowing: boolean;
    /** Go back to the cursor and follow it again */
    resume(): void;
    dispose(): void;
}

export function setupFollowCursor(
    api: alphaTab.AlphaTabApi,
    isPlaying: () => boolean,
    onChange: (isFollowing: boolean) => void,
): FollowCursor {
    const internal = api as unknown as ScrollInternals;
    let isFollowing = true;

    const set = (value: boolean) => {
        if (value !== isFollowing) {
            isFollowing = value;
            onChange(value);
        }
    };

    api.customScrollHandler = {
        [Symbol.dispose]() {},
        forceScrollTo(bounds: BeatBounds) {
            if (isFollowing) {
                internal._defaultScrollHandler?.forceScrollTo(bounds);
            }
        },
        onBeatCursorUpdating(...args: Parameters<alphaTab.IScrollHandler["onBeatCursorUpdating"]>) {
            if (isFollowing) {
                internal._defaultScrollHandler?.onBeatCursorUpdating(...args);
            }
        },
    } as alphaTab.IScrollHandler;

    const hold = () => {
        if (isPlaying() && isFollowing) {
            // Smooth scrolling animates a whole system: stop it halfway
            internal.uiFacade.stopScrolling?.(internal.uiFacade.getScrollContainer());
            set(false);
        }
    };
    const onScrollGesture = (e: Event) => {
        // Scrolling a list or the toolbar does not move the score
        if (!(e.target instanceof Element && e.target.closest(".toolbar"))) {
            hold();
        }
    };
    const onKeyDown = (e: KeyboardEvent) => {
        if (SCROLL_KEYS.includes(e.key) && !e.defaultPrevented && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) {
            hold();
        }
    };
    const onMouseDown = (e: MouseEvent) => {
        // Only the page scrollbar is outside the client area
        if (e.clientX >= document.documentElement.clientWidth) {
            hold();
        }
    };

    window.addEventListener("wheel", onScrollGesture, { passive: true });
    window.addEventListener("touchmove", onScrollGesture, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);

    return {
        get isFollowing() {
            return isFollowing;
        },
        resume() {
            set(true);
            document.querySelector(".at-cursor-bar")?.scrollIntoView({ block: "center", inline: "nearest" });
        },
        dispose() {
            window.removeEventListener("wheel", onScrollGesture);
            window.removeEventListener("touchmove", onScrollGesture);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("mousedown", onMouseDown);
        },
    };
}
