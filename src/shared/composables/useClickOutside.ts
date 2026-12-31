// Closes a popover or a panel when the musician presses anywhere else, while it is on screen.
import { onBeforeUnmount, onMounted, type Ref } from "vue";

/**
 * @param element What the press must fall outside of
 * @param keep Elements outside it that do not close it, such as the button that opened it: they handle it themselves
 * @param close Called on a press outside
 */
export function useClickOutside(element: Ref<HTMLElement | undefined>, keep: string, close: () => void): void {
    // In the capture phase: the score and the toolbar stop the events they handle
    const onPress = ({ target }: PointerEvent) => {
        if (target instanceof Element && !element.value?.contains(target) && !target.closest(keep)) close();
    };
    onMounted(() => document.addEventListener("pointerdown", onPress, true));
    onBeforeUnmount(() => document.removeEventListener("pointerdown", onPress, true));
}
