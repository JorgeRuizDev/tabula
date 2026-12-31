<script setup lang="ts">
import { computed } from "vue";
import HelpDialog from "../../../shared/components/HelpDialog.vue";
import type { Section } from "../gpc-editor.ts";

/** The help of each section of the project editor */
const props = defineProps<{ section: Section }>();
const title = computed(() => ({ youtube: "YouTube", cues: "Cues", pitch: "Pitch", strumming: "Strumming" })[props.section]);
</script>

<template>
    <HelpDialog :title="title" large>
        <template v-if="section === 'youtube'">
            <p><strong>Listen.</strong> It plays a few parts of the video, finds the beats of the tab in them and places the marks. It can also measure how the bends, vibrato and tremolo of the track were played. The Pitch button shows them while rehearsing. If a song was recorded without a click, it needs to listen to more. Check the marks with Listen to mark.</p>
            <p><strong>Tap sync.</strong> Move the video to a few seconds before the song starts and press Tap. Tap about 8 beats, drum hits or notes of a riff, with the space bar or the button. Then do the same with the last section: the score gives the rest. Tap other sections only if they sound off.</p>
            <p><strong>Correct a take.</strong> If you started on another beat, move it with −1 and +1. If the click is a bit early or late, use ±10 ms: your next taps are corrected too.</p>
            <p><strong>Add a mark by hand.</strong> Open Fine adjustment. Find a moment in the video, select a note and press Mark now. For a repeated bar, check the pass.</p>
            <p><strong>Fine-tune a mark.</strong> Select its row or radio button. Use − for an earlier video time and + for a later one. The note stays in place. Listen to mark starts one played bar earlier.</p>
            <p><strong>Navigate.</strong> Double-click a bar to play from there. The three buttons on either side of the speed selector jump 0.5, 1 or 3 seconds, starting from the centre.</p>
        </template>
        <template v-else-if="section === 'pitch'">
            <p><strong>Choose a note.</strong> Click a note with a dot in the score, or use ‹ and ›. Green was heard clearly, amber should be checked, blue was edited. Next to check jumps to the next amber one.</p>
            <p><strong>Correct it.</strong> Grey is what was heard and green is what is kept and shown while rehearsing. Drag a point, or select it and use the arrows. Double-click the line to add a point, and press Delete to remove one.</p>
            <p><strong>Clean up.</strong> It throws away wrong octaves and lonely readings, finds the bend, the release and the vibrato again, and draws a smooth curve without jumps. Clean up all does it for every note of the track that was not edited by hand.</p>
            <p><strong>Listen.</strong> Hear the shape plays the green curve alone. Play the bar plays the recording from that bar.</p>
        </template>
        <template v-else>
            <p><strong>Select bars.</strong> Click a bar, Ctrl-click or ⌘-click to add or remove one, or Shift-click for a range. On touchscreens, turn on Select multiple and tap each bar.</p>
            <template v-if="section === 'cues'">
                <p><strong>Reuse a cue.</strong> Open it, select more bars and press Use in selected bars. Tap × beside a bar to remove that assignment.</p>
                <p><strong>Edit once.</strong> Changes to the text, clicks, voice and advanced options apply to every assigned bar.</p>
            </template>
            <template v-else>
                <p><strong>Create a pattern.</strong> Enter an alias and use the arrows or type U for up, D for down, x for a muted stroke and − for a rest. Put &gt; before an accented stroke.</p>
                <p><strong>Extract and apply.</strong> Extract copies the assigned pattern or reads the score if there is none. Select bars and press Use in these bars. Editing a pattern updates all its assignments.</p>
            </template>
        </template>
        <p><strong>Save</strong> keeps the changes. History restores a saved version for editing. The history is temporary and can be lost on reload.</p>
    </HelpDialog>
</template>
