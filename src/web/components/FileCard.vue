<script setup lang="ts">
import { computed, ref } from 'vue';
import { prefs } from '../composables/usePrefs.ts';
import { loadFull, stageFile, state, type ViewFile } from '../composables/useReview.ts';
import { isViewed, setViewed } from '../composables/useViewed.ts';
import { blocks, kb, splitPath, STATUS } from '../format.ts';
import DiffTable from './DiffTable.vue';

const props = defineProps<{ v: ViewFile; cur: boolean }>();

const f = computed(() => props.v.file);
const viewed = computed(() => isViewed(props.v.key, f.value.hash));
const parts = computed(() => splitPath(f.value.path));
const bar = computed(() => blocks(f.value.additions, f.value.deletions));
const loading = ref(false);
const loadError = ref<string | null>(null);

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    await loadFull(props.v);
  } catch (e) {
    loadError.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

function onViewed(e: Event) {
  void setViewed(props.v.key, f.value.hash, (e.target as HTMLInputElement).checked);
}
</script>

<template>
  <section :class="['card', { 'is-viewed': viewed && !prefs.one, cur }]" :data-idx="v.idx">
    <div class="card-h">
      <span v-if="v.group" :class="['badge', v.group]">{{ v.group }}</span>
      <span :class="['st', 'st-' + f.status]" :title="STATUS[f.status]">{{ f.status }}</span>
      <span class="path">
        <span v-if="f.oldPath && f.oldPath !== f.path" class="dir">{{ f.oldPath }} → </span>
        <span class="dir">{{ parts[0] }}</span><b>{{ parts[1] }}</b>
      </span>
      <span class="pa">+{{ f.additions }}</span>
      <span class="pd">−{{ f.deletions }}</span>
      <span class="blocks" aria-hidden="true"><i v-for="(b, i) in bar" :key="i" :class="b" /></span>
      <span class="grow" />
      <button
        v-if="v.source !== 'compare'"
        type="button"
        class="vw sgc"
        :disabled="state.staging !== ''"
        :title="v.source === 'unstaged' ? 'Stage this file' : 'Unstage this file'"
        @click="stageFile(v)"
      >
        {{ state.staging === v.key ? '…' : v.source === 'unstaged' ? '+ Stage' : '− Unstage' }}
      </button>
      <label class="vw"><input type="checkbox" :checked="viewed" @change="onViewed" />Viewed</label>
    </div>
    <div v-if="!viewed || prefs.one" class="cb">
      <div v-if="f.binary" class="big">
        <span>Binary file changed</span>
        <code>{{ f.oldSize === null ? 'added' : kb(f.oldSize) }} → {{ f.newSize === null ? 'deleted' : kb(f.newSize) }}</code>
      </div>
      <div v-else-if="f.tooLarge" class="big">
        <span
          >Large diff: <i class="pa">+{{ f.additions }}</i> <i class="pd">−{{ f.deletions }}</i> lines</span
        >
        <button class="ib" type="button" :disabled="loading" @click="load">{{ loading ? 'Loading…' : 'Load diff' }}</button>
        <span v-if="loadError" class="err" role="alert">{{ loadError }}</span>
      </div>
      <div v-else-if="!f.hunks.length" class="big">
        <span>No line changes{{ f.status === 'R' ? ' (renamed only)' : '' }}.</span>
      </div>
      <DiffTable v-else :file="f" :fkey="v.key" />
    </div>
  </section>
</template>
