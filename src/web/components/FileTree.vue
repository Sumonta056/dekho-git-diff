<script setup lang="ts">
import { computed, reactive } from 'vue';
import { stageFile, state, view, type ViewFile } from '../composables/useReview.ts';
import { isViewed } from '../composables/useViewed.ts';
import { STATUS } from '../format.ts';
import { prefs } from '../composables/usePrefs.ts';
import { buildTree, flattenTree, nameList, type TreeRow } from '../tree.ts';

const emit = defineEmits<{ jump: [idx: number] }>();

interface TreeGroup {
  name: string | null;
  count: number;
  rows: TreeRow<ViewFile>[];
}

const closed = reactive(new Set<string>());
const dirKey = (group: string | null, path: string) => `${group ?? ''}:${path}`;

function toggleDir(group: string | null, path: string) {
  const k = dirKey(group, path);
  if (closed.has(k)) closed.delete(k);
  else closed.add(k);
}

const skipped = computed(() => (state.mode === 'changes' ? (state.changes?.untrackedSkipped ?? 0) : 0));

const groups = computed<TreeGroup[]>(() => {
  const names: (string | null)[] = state.mode === 'changes' ? ['Staged', 'Unstaged'] : [null];
  return names.map((name) => {
    const files = view.value.files.filter((v) => v.group === name);
    const pathOf = (v: ViewFile) => v.file.path;
    const rows = prefs.tree ? flattenTree(buildTree(files, pathOf), (path) => closed.has(dirKey(name, path))) : nameList(files, pathOf);
    return { name, count: files.length, rows };
  });
});
</script>

<template>
  <div class="tree">
    <span class="lbl pad">Files</span>
    <template v-for="g in groups" :key="g.name ?? 'all'">
      <div v-if="g.name" class="grp pad">
        <span>{{ g.name }}</span><span class="n">{{ g.count }}</span>
      </div>
      <p v-if="g.name && !g.count" class="none pad">No {{ g.name.toLowerCase() }} changes.</p>
      <template v-for="r in g.rows" :key="r.node.kind === 'dir' ? 'd:' + r.node.path : r.node.item.key">
        <button
          v-if="r.node.kind === 'dir'"
          type="button"
          :class="['tdir', { closed: closed.has(dirKey(g.name, r.node.path)) }]"
          :style="{ '--d': r.depth }"
          :title="r.node.path + '/'"
          :aria-expanded="!closed.has(dirKey(g.name, r.node.path))"
          @click="toggleDir(g.name, r.node.path)"
        >
          <span class="chev" aria-hidden="true">▾</span>
          <span class="nm">{{ r.node.label }}/</span>
          <span class="cnt">{{ r.node.count }}</span>
        </button>
        <div v-else :class="['trow', { on: r.node.item.idx === state.cur }]">
          <button
            type="button"
            :class="['tf', { seen: isViewed(r.node.item.key, r.node.item.file.hash), on: r.node.item.idx === state.cur }]"
            :style="{ '--d': r.depth }"
            :title="r.node.item.file.path"
            :aria-current="r.node.item.idx === state.cur ? 'true' : undefined"
            @click="emit('jump', r.node.item.idx)"
          >
            <span :class="['st', 'st-' + r.node.item.file.status]" :title="STATUS[r.node.item.file.status]">{{
              r.node.item.file.status
            }}</span>
            <span class="nm">{{ r.node.name }}</span>
            <span v-if="isViewed(r.node.item.key, r.node.item.file.hash)" class="ok" aria-label="Viewed">✓</span>
          </button>
          <button
            v-if="r.node.item.source !== 'compare'"
            type="button"
            class="sg"
            :disabled="state.staging !== ''"
            :aria-label="(r.node.item.source === 'unstaged' ? 'Stage ' : 'Unstage ') + r.node.item.file.path"
            :title="r.node.item.source === 'unstaged' ? 'Stage file' : 'Unstage file'"
            @click="stageFile(r.node.item)"
          >
            {{ r.node.item.source === 'unstaged' ? '+' : '−' }}
          </button>
        </div>
      </template>
      <p v-if="g.name === 'Unstaged' && skipped" class="none pad">
        {{ skipped }} more untracked file{{ skipped > 1 ? 's' : '' }} not shown
      </p>
    </template>
  </div>
</template>
