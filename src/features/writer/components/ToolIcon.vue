<script setup lang="ts">
/**
 * The icon of a button of the writing bar: a music glyph, a Font Awesome icon or a short text.
 * Each music glyph has its own baseline in the font, so they are measured and drawn with their
 * ink in the middle of the same box. The tall ones (arpeggios, short figures) are made smaller.
 */
import { ref } from "vue";
import type { ToolButton } from "../toolbar.ts";

defineProps<{ button: ToolButton }>();
</script>

<script lang="ts">
const MUSIC_FAMILY = "Tabula Bravura";
const BOX = 26;
const fontReady = ref(false);
{
    const loaded = [...document.fonts].find((font) => font.family.replace(/"/g, "") === MUSIC_FAMILY);
    const font = loaded ?? new FontFace(MUSIC_FAMILY, `url(${import.meta.env.BASE_URL}font/Bravura.woff2)`);
    if (!loaded) document.fonts.add(font);
    font.load().then(() => fontReady.value = true, () => {});
}

const boxes = new Map<string, { width: number; size: number; x: number; y: number }>();
function glyphBox(glyph: string) {
    const known = boxes.get(glyph);
    if (known) return known;
    const context = document.createElement("canvas").getContext("2d")!;
    let size = 22;
    context.font = `${size}px "${MUSIC_FAMILY}"`;
    let ink = context.measureText(glyph);
    const height = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
    if (height > BOX - 2) {
        size = Math.floor(size * (BOX - 2) / height);
        context.font = `${size}px "${MUSIC_FAMILY}"`;
        ink = context.measureText(glyph);
    }
    const width = Math.max(Math.ceil(ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight) + 2, 14);
    const box = {
        width,
        size,
        x: width / 2 + (ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 2,
        y: BOX / 2 + (ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 2,
    };
    boxes.set(glyph, box);
    return box;
}
</script>

<template>
    <svg v-if="button.glyph && fontReady" class="ic music" aria-hidden="true" :width="glyphBox(button.glyph).width" :height="BOX" :viewBox="`0 0 ${glyphBox(button.glyph).width} ${BOX}`">
        <text :x="glyphBox(button.glyph).x" :y="glyphBox(button.glyph).y" :font-size="glyphBox(button.glyph).size">{{ button.glyph }}</text>
    </svg>
    <span v-else-if="button.glyph" class="ic" aria-hidden="true"></span>
    <span v-else-if="button.fa" class="ic" aria-hidden="true"><font-awesome-icon :icon="button.fa" /></span>
    <span v-else-if="button.icon" class="ic text-icon" aria-hidden="true">{{ button.icon }}</span>
</template>

<style scoped lang="scss">
.ic {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
}
.music {
    font-family: "Tabula Bravura", serif;
    fill: currentColor;
    overflow: visible;
}
.text-icon {
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-weight: 700;
}
</style>
