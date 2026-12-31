<script lang="ts">
import { defineComponent, type PropType } from "vue";
import type { BarMap, TickRange } from "../../player/bar-map.ts";
import { HeardTick } from "../../player/heard-tick.ts";
import type { MarkText } from "../../listen/listen-marks.ts";
import { FontAwesomeIcon } from "../../../app/icon.ts";
import ChordDiagram from "../../player/components/ChordDiagram.vue";
import { chordsAround, type Lane, type LaneChord } from "../beginner-lane.ts";
import { draw, layoutOf, type Palette, pxPerTickFor } from "../beginner-draw.ts";
import { paintSilk } from "../beginner-silk.ts";
import { type KaraokeLine, linesAround, sungAt } from "../beginner-lyrics.ts";

const WHOLE = 3840;
/** The next chord is told this far ahead */
const NEXT_TICKS = 2 * WHOLE;
/** Half the width of the soft edge between what is sung and what is not: the lyrics of a file are not always in time */
const SOFT_EDGE = 36;

/** Beginner mode (R78): the neck stays and the music comes to it. Only shown: what sounds is the rehearsal of the page. */
export default defineComponent({
    components: { ChordDiagram, FontAwesomeIcon },
    props: {
        lane: { type: Object as PropType<Lane>, required: true },
        trackName: { type: String, required: true },
        getMap: { type: Function as PropType<() => BarMap>, required: true },
        getTick: { type: Function as PropType<() => number>, required: true },
        /** Ticks per millisecond, 0 when stopped */
        getRate: { type: Function as PropType<() => number>, required: true },
        getRange: { type: Function as PropType<() => TickRange | null>, required: true },
        /** Of the audio output, in ms */
        latency: { type: Number, required: true },
        /** What Listen made of an attack, by its key */
        markOf: { type: Function as PropType<(key: string) => MarkText | null | undefined>, required: true },
        listening: { type: Boolean, default: false },
        /** The score is shown light: the neck follows it */
        light: { type: Boolean, default: false },
        /** Notes in time of the last lap, empty without any */
        result: { type: String, default: "" },
    },
    emits: ["close"],
    data() {
        return {
            current: null as LaneChord | null,
            next: null as LaneChord | null,
            isPortrait: innerHeight > innerWidth,
            barText: "",
            sung: -1,
            coming: -1,
        };
    },
    computed: {
        lyrics(): KaraokeLine[] {
            return this.lane.lyrics ?? [];
        },
        sungLine(): KaraokeLine | undefined {
            return this.lyrics[this.sung];
        },
        comingLine(): KaraokeLine | undefined {
            return this.lyrics[this.coming];
        },
    },
    watch: {
        light() {
            // The colors change with the class, after the render
            this.$nextTick(() => {
                if (!this.size.width) return;
                this.palette = this.readPalette();
                this.paintBackground(this.size.width, this.size.height);
            });
        },
    },
    mounted() {
        this.heard = new HeardTick();
        this.size = { width: 0, height: 0 };
        const canvas = this.$refs.canvas as HTMLCanvasElement;
        this.resize = new ResizeObserver(() => {
            const { width, height } = canvas.getBoundingClientRect();
            const ratio = devicePixelRatio || 1;
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            this.size = { width, height, ratio };
            this.palette = this.readPalette();
            this.paintBackground(width, height);
            this.isPortrait = innerHeight > innerWidth;
        });
        this.resize.observe(canvas);
        const loop = () => {
            this.paint();
            this.frame = requestAnimationFrame(loop);
        };
        loop();
    },
    unmounted() {
        cancelAnimationFrame(this.frame);
        this.resize?.disconnect();
    },
    methods: {
        /** The colors of the panels of the rehearsal, which the canvas can not read by itself */
        readPalette(): Palette {
            const style = getComputedStyle(this.$el as HTMLElement);
            const read = (name: string) => style.getPropertyValue(name).trim();
            return {
                canvas: read("--canvas"),
                surface: read("--surface"),
                line: read("--line"),
                ink: read("--ink"),
                hit: read("--beginner-hit"),
                font: read("--bs-body-font-family") || "sans-serif",
            };
        },
        paintBackground(width: number, height: number) {
            const style = getComputedStyle(this.$el as HTMLElement);
            const read = (name: string) => style.getPropertyValue(name).trim();
            paintSilk(this.$refs.silk as HTMLCanvasElement, width, height, {
                base: read("--canvas"),
                light: read("--silk-from"),
                warm: read("--silk-middle"),
                cool: read("--silk-to"),
                sheen: read("--ink"),
                isLight: this.light,
            });
        },
        paint() {
            const canvas = this.$refs.canvas as HTMLCanvasElement | undefined;
            const context = canvas?.getContext("2d");
            const { width, height, ratio } = this.size;
            if (!context || !width || !height || !this.palette) return;
            const tick = this.heard.at(this.getTick(), this.getRate(), this.getRange(), this.latency);
            const map = this.getMap();
            const bar = map.at(tick);
            const { hitX } = layoutOf(width, height, this.lane.strings, this.lyrics.length > 0);
            const barTicks = bar ? bar.end - bar.start : WHOLE;
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            draw(context, { palette: this.palette, width, height, tick, pxPerTick: pxPerTickFor(width, hitX, barTicks), range: this.getRange(), lane: this.lane, markOf: this.markOf });
            // Vue only hears of it when it changes
            const { current, next } = chordsAround(this.lane, tick);
            if (current !== this.current) this.current = current;
            const soon = next && next.tick - tick <= NEXT_TICKS ? next : null;
            if (soon !== this.next) this.next = soon;
            const text = bar ? `Bar ${bar.index + 1}` : "";
            if (text !== this.barText) this.barText = text;
            this.sing(tick);
        },
        /** Moves the lit part of the line of lyrics to the tick */
        sing(tick: number) {
            if (!this.lyrics.length) return;
            const { current, next } = linesAround(this.lyrics, tick);
            if (current !== this.sung) {
                this.sung = current;
                // Another line is another element
                this.litTo = "";
            }
            if (next !== this.coming) this.coming = next;
            const line = this.lyrics[current];
            const element = this.$refs.sung as HTMLElement | undefined;
            if (!line || !element) return;
            const sung = sungAt(line, tick);
            const spans = element.children;
            const whole = Math.floor(sung);
            let at = -SOFT_EDGE;
            if (sung > 0) {
                const span = (spans[Math.min(whole, spans.length - 1)] ?? element) as HTMLElement;
                const part = whole >= spans.length ? 1 : sung - whole;
                at = span.offsetLeft + part * span.offsetWidth;
            }
            const value = `${Math.round(at)}px`;
            if (value !== this.litTo) {
                this.litTo = value;
                element.style.setProperty("--lit-to", value);
            }
        },
    },
});
</script>

<template>
    <section class="beginner-view" :class="light ? 'light' : 'rehearsal-dark'" aria-label="Beginner mode">
        <canvas ref="silk" class="silk" aria-hidden="true"></canvas>
        <canvas ref="canvas" aria-hidden="true"></canvas>
        <p v-if="!lane.strings" class="empty" role="status">{{ trackName }} has no strings. Choose a guitar or bass track to see it here.</p>
        <div class="chords" v-if="(current && current.fingering.origin !== 'none') || (next && next.fingering.origin !== 'none')">
            <div v-if="current && current.fingering.origin !== 'none'" class="chord" aria-label="Chord now">
                <strong>{{ current.fingering.name || "Chord" }}</strong>
                <ChordDiagram :fingering="current.fingering" />
            </div>
            <div v-if="next && next.fingering.origin !== 'none'" class="chord next" aria-label="Next chord">
                <small>Next</small>
                <strong>{{ next.fingering.name || "Chord" }}</strong>
                <ChordDiagram :fingering="next.fingering" />
            </div>
        </div>
        <div class="karaoke" v-if="lyrics.length" aria-label="Lyrics">
            <p v-if="sungLine" :key="sung" ref="sung" class="sung"><span v-for="(syllable, i) in sungLine.syllables" :key="i">{{ syllable.text }}</span></p>
            <p v-if="comingLine" :key="coming" class="coming">{{ comingLine.syllables.map(({ text }) => text).join("") }}</p>
        </div>
        <div class="status">
            <span>{{ barText }} · {{ trackName }}</span>
            <span v-if="listening" class="result" role="status" title="Notes in time in the last lap">
                <font-awesome-icon icon="microphone" /> {{ result || "Listening…" }}
            </span>
            <button type="button" aria-label="Back to the tab" title="Back to the tab" @click="$emit('close')"><font-awesome-icon icon="xmark" /></button>
        </div>
        <p v-if="isPortrait" class="turn">Turn the phone for more room</p>
    </section>
</template>

<style scoped lang="scss">
.beginner-view {
    // The band of silk behind the neck, in the colors of the app: the accent, its dark green and a touch of red
    --silk-from: var(--accent);
    --silk-middle: var(--soft-accent, #26352e);
    --silk-to: var(--play, #d2301c);
    --beginner-hit: var(--accent);
    font-family: var(--bs-body-font-family);

    --sung: var(--accent);
    --unsung: color-mix(in srgb, var(--ink) 50%, transparent);

    &.light {
        // The accent is lost on white
        --beginner-hit: var(--cursor-edge);
        --sung: var(--ink);
        --unsung: color-mix(in srgb, var(--ink) 38%, transparent);
    }

    position: fixed;
    top: var(--beginner-top, 0px);
    right: 0;
    bottom: var(--bar-height, 0px);
    left: 0;
    z-index: 990;
    overflow: hidden;
    background: var(--canvas);
    color: var(--ink);
    touch-action: none;
    user-select: none;
}

canvas {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
}

.silk {
    position: absolute;
    inset: 0;
}

.chords {
    position: absolute;
    top: 8px;
    left: 8px;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    max-width: 176px;
    pointer-events: none;
}

.chord {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 4px 6px 2px;
    border-radius: 10px;
    border: 1px solid var(--edge);
    background: var(--ink);
    color: var(--canvas);
    // The diagram is drawn for a wide tile
    :deep(svg) {
        width: 84px;
        height: auto;
        max-height: 34vh;
    }

    strong {
        font-size: 1.05rem;
        line-height: 1.1;
    }

    &.next {
        opacity: .75;

        :deep(svg) {
            width: 58px;
        }

        strong {
            font-size: .85rem;
        }
    }

    small {
        font-size: .65rem;
        text-transform: uppercase;
        letter-spacing: .04em;
    }
}

.status {
    position: absolute;
    right: 8px;
    bottom: 4px;
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: .8rem;

    > span {
        padding: 3px 8px;
        border-radius: 12px;
        border: 1px solid var(--line);
        background: var(--surface);
    }

    .result {
        border-color: var(--accent);
        background: var(--accent);
        color: var(--on-accent);
        font-weight: 700;
    }

    button {
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border: 1px solid var(--line);
        border-radius: 50%;
        background: var(--surface);
        color: var(--ink);
    }
}

.karaoke {
    position: absolute;
    bottom: 6px;
    left: 12px;
    // The bar and the button stay at the right
    right: 300px;
    pointer-events: none;

    p {
        margin: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
    }
}

.sung {
    // The parent of the syllables, for where each one is
    position: relative;
    font-size: 1.3rem;
    font-weight: 700;
    line-height: 1.25;
    // A soft edge instead of a sharp one: the lyrics of a file are not always exactly in time. As SOFT_EDGE.
    --soft: 36px;
    background: linear-gradient(90deg, var(--sung) calc(var(--lit-to, -100px) - var(--soft)), var(--unsung) calc(var(--lit-to, -100px) + var(--soft)));
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
}

.coming {
    font-size: .9rem;
    color: var(--unsung);
}

@media (max-width: 599px) {
    .karaoke {
        // The bar of the status goes over them on a narrow screen
        bottom: 48px;
        right: 12px;
    }
}

.empty,
.turn {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    margin: 0;
    padding: 6px 12px;
    border-radius: 6px;
    border: 1px solid var(--line);
    background: var(--surface);
    text-align: center;
}

.empty {
    top: 45%;
}

.turn {
    top: 8px;
    font-size: .8rem;
}
</style>
