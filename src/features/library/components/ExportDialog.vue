<script lang="ts">
import { defineComponent } from "vue";
import { generalError } from "../../../app/app.js";
import { exportCues } from "../import-tab.ts";
import { pack } from "../gpc.ts";
import { saveFile } from "@/shared/download.ts";
import { library } from "../library.ts";
import type { CueLayout, CueReport } from "../../cues/cue-score.ts";
import type { Cue } from "../../cues/cues.ts";

type Format = "gpc" | "gp" | "original";
type Song = Awaited<ReturnType<typeof library.loadSong>>;

/** Save a song with its cues (F27). Shows what a Guitar Pro copy cannot carry before writing it. */
export default defineComponent({
    props: {
        id: { type: String, required: true },
    },
    emits: ["close"],
    data() {
        return {
            song: null as Pick<Song, "data" | "files"> | null,
            format: "gpc" as Format,
            hasCopy: false,
            layout: "guide" as CueLayout,
            report: null as CueReport | null,
            error: "",
            isWorking: false,
        };
    },
    computed: {
        cues(): Cue[] {
            return this.song?.data.cues ?? [];
        },
        counts(): string {
            const count = (test: (cue: Cue) => boolean) => this.cues.filter(test).length;
            const names: [number, string][] = [
                [count((cue) => cue.track === undefined), "for everyone"],
                [count((cue) => cue.track !== undefined), "for a track"],
                [count((cue) => !cue.enabled), "off"],
                [count((cue) => cue.status === "pending"), "without a place"],
            ];
            return `${this.cues.length} cues` + names.filter(([amount]) => amount).map(([amount, name]) => ` · ${amount} ${name}`).join("");
        },
        needsCopy(): boolean {
            return this.format === "gp" || (this.format === "gpc" && this.hasCopy);
        },
        isLossy(): boolean {
            return !!this.report && this.report.excluded.length + this.report.approximate.length + this.report.differences.length > 0;
        },
        action(): string {
            if (this.format === "gpc") {
                return this.hasCopy && this.error ? "Save without the copy" : "Save project";
            }
            return this.format === "gp" && this.isLossy ? "Save anyway" : "Save score";
        },
        version(): string {
            return `${this.needsCopy} ${this.layout}`;
        },
    },
    watch: {
        version: "review",
    },
    created() {
        this.copy = null as Blob | null;
        this.run = 0;
    },
    async mounted() {
        (this.$refs.dialog as HTMLDialogElement).showModal();
        try {
            this.song = await library.loadSong(this.id);
        } catch (error) {
            generalError(error);
            this.$emit("close");
        }
    },
    methods: {
        async review() {
            const run = ++this.run;
            this.copy = null;
            this.report = null;
            this.error = "";
            this.isWorking = this.needsCopy;
            if (!this.needsCopy) {
                return;
            }
            try {
                const { bytes, report } = await exportCues(this.song!.files.get(this.song!.data.score.key)!, this.cues, this.layout);
                if (run === this.run) {
                    this.copy = new Blob([bytes]);
                    this.report = report;
                }
            } catch (error) {
                if (run === this.run) {
                    this.error = error instanceof Error ? error.message : String(error);
                }
            } finally {
                if (run === this.run) {
                    this.isWorking = false;
                }
            }
        },
        async save() {
            const { data, files } = this.song!;
            try {
                if (this.format === "gpc") {
                    saveFile(await pack(data, files, this.hasCopy && this.copy ? this.copy : undefined), data.title + ".gpc");
                } else if (this.format === "gp") {
                    saveFile(this.copy!, data.title + ".gp");
                } else {
                    saveFile(files.get(data.score.key)!, data.score.filename);
                }
                this.$emit("close");
            } catch (error) {
                generalError(error);
            }
        },
    },
});
</script>

<template>
    <dialog ref="dialog" class="export-dialog" aria-label="Export" @close='$emit("close")' @keydown.stop>
        <form method="dialog" @submit.prevent="save()" v-if="song">
            <h4>Export “{{ song.data.title }}”</h4>
            <p>{{ counts }}</p>
            <label class="choice"><input type="radio" class="form-check-input" value="gpc" v-model="format" />
                <span>Project (.gpc)<small>Everything: score, recordings, settings, all the cues, the strumming patterns and the measured bends. It opens here. Only the current score goes, not its file history.</small></span></label>
            <label class="choice inner" v-if='format === "gpc"'><input type="checkbox" class="form-check-input" v-model="hasCopy" />
                <span>Include a copy for Guitar Pro<small>Inside the file, as exchange/score.gp. To take it out, open the .gpc as a ZIP file.</small></span></label>
            <label class="choice"><input type="radio" class="form-check-input" value="gp" v-model="format" />
                <span>Score with the cues as text (.gp)<small>For Guitar Pro. It neither speaks the cues nor has your recordings.</small></span></label>
            <label class="choice"><input type="radio" class="form-check-input" value="original" v-model="format" />
                <span>Original score<small>{{ song.data.score.filename }}, as you imported it, without the cues.</small></span></label>

            <template v-if="needsCopy">
                <label class="layout">Write the cues<select class="form-select" aria-label="Write the cues" v-model="layout">
                    <option value="guide">In a silent track of their own</option>
                    <option value="notes">Next to the part they are for</option>
                </select></label>
                <div class="report" role="status" aria-label="Result">
                    <p v-if="isWorking">Writing and checking the score…</p>
                    <p v-else-if="error">The Guitar Pro copy could not be made: {{ error }}</p>
                    <template v-else-if="report">
                        <p>{{ report.exact }} in their exact place · {{ report.approximate.length }} moved to a close one · {{ report.excluded.length }} left out</p>
                        <ul>
                            <li v-for="text in [...report.excluded, ...report.approximate].slice(0, 20)" :key="text">{{ text }}</li>
                        </ul>
                        <p v-if="report.differences.length">The music is not the same as in the original in: {{ report.differences.slice(0, 8).join("; ") }}. Keep the original too.</p>
                        <p v-else>The notes, tempos, meters, repeats and other texts are the same as in the original.</p>
                        <p v-if='format === "gp" && isLossy'>To keep everything, save the project too.</p>
                    </template>
                </div>
            </template>
            <div class="buttons">
                <button type="button" class="btn btn-secondary" @click='$emit("close")'>Cancel</button>
                <button class="btn btn-primary" :disabled='isWorking || (format === "gp" && !report)'>{{ action }}</button>
            </div>
        </form>
    </dialog>
</template>

<style scoped lang="scss">
.export-dialog {
    width: 560px;
    max-width: calc(100vw - 20px);
    padding: 22px;
    border: 0;
    border-radius: 6px;
    background: var(--surface);
    color: var(--ink);

    &::backdrop {
        background: rgba(0, 0, 0, 0.6);
    }
}

.choice {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;

    &.inner {
        margin-left: 28px;
    }

    small {
        display: block;
        color: var(--muted);
    }
}

.layout {
    display: block;
    margin: 14px 0;
}

.report {
    padding: 10px 14px;
    border-radius: 3px;
    background: var(--raised);

    p {
        margin: 4px 0;
    }
}

.buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
}
</style>
