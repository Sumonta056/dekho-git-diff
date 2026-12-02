<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import FileCard from './components/FileCard.vue';
import Sidebar from './components/Sidebar.vue';
import { useKeys } from './composables/useKeys.ts';
import { useLive } from './composables/useLive.ts';
import { FONT_DEFAULT, prefs, setFontSize } from './composables/usePrefs.ts';
import { refresh, setMode, state, stepCommit, view } from './composables/useReview.ts';
import { isViewed, loadViewed, setViewed, viewedError } from './composables/useViewed.ts';

const stream = ref<HTMLElement | null>(null);
let spyHold = 0;

const { age, now, pulse, connected, markChanged } = useLive(async () => {
  const top = stream.value?.scrollTop ?? 0;
  await refresh();
  markChanged();
  await nextTick();
  if (stream.value) stream.value.scrollTop = top;
});

const shown = computed(() => {
  const files = view.value.files;
  if (!prefs.one) return files;
  const v = files[state.cur];
  return v ? [v] : [];
});

const emptyText = computed(() => {
  if (view.value.hidden) return 'Every change is whitespace only. Turn off "Hide whitespace changes" to see them.';
  if (state.mode === 'changes') return 'Your working tree is clean.';
  if (!state.base || !state.head) return 'This repo has no branches to compare.';
  return state.compare?.empty ?? 'This view has no changed files.';
});

function smooth(): ScrollBehavior {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

function jump(i: number) {
  if (prefs.one) {
    state.cur = i;
    if (stream.value) stream.value.scrollTop = 0;
    return;
  }
  const st = stream.value;
  const el = st?.querySelector<HTMLElement>(`[data-idx="${i}"]`);
  if (!st || !el) return;
  state.cur = i;
  spyHold = Date.now() + 700;
  if (st.scrollHeight > st.clientHeight + 1) st.scrollTo({ top: el.offsetTop - 16, behavior: smooth() });
  else el.scrollIntoView({ block: 'start', behavior: smooth() });
}

let spyQueued = false;
function onScroll() {
  if (spyQueued) return;
  spyQueued = true;
  requestAnimationFrame(() => {
    spyQueued = false;
    const st = stream.value;
    if (!st || prefs.one || Date.now() < spyHold) return;
    const top = Math.max(st.getBoundingClientRect().top, 0) + 24;
    let cur = 0;
    st.querySelectorAll<HTMLElement>('.card').forEach((el, i) => {
      if (el.getBoundingClientRect().top <= top) cur = i;
    });
    if (cur !== state.cur) state.cur = cur;
  });
}

function toggleCurrentViewed() {
  const files = view.value.files;
  const v = files[state.cur];
  if (!v) return;
  const was = isViewed(v.key, v.file.hash);
  void setViewed(v.key, v.file.hash, !was);
  const next = !was && state.cur < files.length - 1 ? state.cur + 1 : state.cur;
  void nextTick(() => jump(next));
}

function step(d: 1 | -1) {
  const n = view.value.files.length;
  if (n) jump(Math.max(0, Math.min(n - 1, state.cur + d)));
}

useKeys(
  {
    j: () => step(1),
    k: () => step(-1),
    v: toggleCurrentViewed,
    s: () => (prefs.layout = prefs.layout === 'split' ? 'unified' : 'split'),
    w: () => (prefs.wrap = !prefs.wrap),
    o: () => {
      prefs.one = !prefs.one;
      void nextTick(() => jump(state.cur));
    },
    '1': () => setMode('changes'),
    '2': () => setMode('compare'),
    '[': () => stepCommit(-1),
    ']': () => stepCommit(1),
    '\\': () => (prefs.side = !prefs.side),
    'mod+=': () => setFontSize(prefs.fontSize + 1),
    'mod++': () => setFontSize(prefs.fontSize + 1),
    'mod+-': () => setFontSize(prefs.fontSize - 1),
    'mod+0': () => setFontSize(FONT_DEFAULT),
    ',': () => (state.settings = !state.settings),
  },
  () => {
    if (!state.settings) return false;
    state.settings = false;
    return true;
  },
);

function onDocClick(e: MouseEvent) {
  if (!state.settings) return;
  const t = e.target;
  if (t instanceof Element && t.closest('.pop, .gear')) return;
  state.settings = false;
}

watch(
  () => [state.mode, state.commit, state.base, state.head],
  async () => {
    await nextTick();
    if (stream.value) stream.value.scrollTop = 0;
  },
);

watch(
  () => state.repo?.name,
  (name) => {
    document.title = name ? `dekho · ${name}` : 'dekho';
  },
);

async function retry() {
  state.loading = true;
  state.error = null;
  state.compareError = null;
  await refresh();
  markChanged();
}

onMounted(() => {
  document.addEventListener('scroll', onScroll, true);
  document.addEventListener('click', onDocClick);
  void loadViewed();
  void refresh().then(markChanged);
});

onUnmounted(() => {
  document.removeEventListener('scroll', onScroll, true);
  document.removeEventListener('click', onDocClick);
});
</script>

<template>
  <div :class="['app', { collapsed: !prefs.side }]">
    <Sidebar :age="age" :pulse="pulse" :connected="connected" :now="now" @jump="jump" />
    <main ref="stream" :class="['stream', { wrap: prefs.wrap }]">
      <div v-if="state.loading" class="skel" aria-busy="true" aria-label="Loading changes">
        <div />
        <div />
        <div />
      </div>
      <div v-else-if="state.error || (state.mode === 'compare' && state.compareError)" class="empty-st" role="alert">
        <b>Could not load the diff</b>{{ state.error ?? state.compareError }}<br />
        <button type="button" class="ib" @click="retry">Retry</button>
      </div>
      <div v-else-if="!view.files.length" class="empty-st"><b>No changes</b>{{ emptyText }}</div>
      <template v-else>
        <p v-if="viewedError" class="note" role="alert">Could not save the Viewed mark: {{ viewedError }}</p>
        <p v-if="state.stageError" class="note err" role="alert">{{ state.stageError }}</p>
        <FileCard v-for="v in shown" :key="v.key" :v="v" :cur="v.idx === state.cur" />
      </template>
    </main>
  </div>
</template>
