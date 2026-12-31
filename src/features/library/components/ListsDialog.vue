<script setup lang="ts">
import { onMounted, ref, shallowRef } from "vue";
import { generalError } from "../../../app/app.ts";
import { library, type SongList } from "../library.ts";

/** The lists where a song is. Each change is saved at once. */
const props = defineProps<{ id: string; name: string }>();
const emit = defineEmits<{ changed: []; close: [] }>();

const dialog = ref<HTMLDialogElement>();
const lists = shallowRef<SongList[]>([]);
const newList = ref("");

const refresh = async () => lists.value = await library.listLists();

/** Saved whole or not at all, and the dialog always shows what is saved. */
async function run(failure: string, action: () => Promise<unknown>) {
    try {
        await action();
        return true;
    } catch (error) {
        generalError(new Error(`${failure} Nothing was changed. ${error instanceof Error ? error.message : ""}`));
        return false;
    } finally {
        await refresh().catch(generalError);
        emit("changed");
    }
}

async function toggle(target: SongList, event: Event) {
    const box = event.target as HTMLInputElement;
    const saved = await run(
        `Could not ${box.checked ? "add" : "remove"} “${props.name}” ${box.checked ? "to" : "from"} “${target.name}”.`,
        () => library.setInList(target.id, props.id, box.checked),
    );
    if (!saved) box.checked = !box.checked;
}

async function add() {
    if (await run("Could not create the list.", () => library.createList(newList.value))) newList.value = "";
}

onMounted(() => {
    dialog.value!.showModal();
    refresh().catch(generalError);
});
</script>

<template>
    <dialog ref="dialog" class="rounded border p-4" aria-labelledby="list-dialog-title" @close="$emit('close')" @keydown.stop>
        <h4 id="list-dialog-title">Lists with {{ name }}</h4>
        <p v-if="!lists.length">There are no lists yet.</p>
        <label v-for="item in lists" :key="item.id" class="d-flex gap-2 mb-2">
            <input type="checkbox" :checked="item.songs.includes(id)" @change="toggle(item, $event)">
            {{ item.name }}
        </label>
        <form class="input-group my-3" @submit.prevent="add">
            <input v-model="newList" class="form-control" placeholder="New list" aria-label="Name of a new list" maxlength="512">
            <button class="btn btn-outline-secondary" :disabled="!newList.trim()">Create</button>
        </form>
        <button class="btn btn-primary" @click="dialog!.close()">Done</button>
    </dialog>
</template>
