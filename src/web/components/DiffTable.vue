<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { FileDiff } from '../../shared/types.ts';
import { prefs } from '../composables/usePrefs.ts';
import { state, toggleFold } from '../composables/useReview.ts';
import { hiddenAbove, hunkTitle, splitRows, unifiedRows, type LineTokens } from '../rows.ts';
import CodeText from './CodeText.vue';

const props = defineProps<{ file: FileDiff; fkey: string }>();

const toks = ref<LineTokens[] | null>(null);
watch(
  () => props.file,
  (f, old) => {
    if (old?.hash !== f.hash) toks.value = null;
    void import('../composables/useHighlight.ts')
      .then((m) => m.highlightFile(f))
      .then((t) => {
        if (props.file === f) toks.value = t;
      });
  },
  { immediate: true },
);

const split = computed(() => prefs.layout === 'split');

const showOld = computed(() => props.file.hunks.some((h) => h.lines.some((l) => l.oldNo !== null)));
const showNew = computed(() => props.file.hunks.some((h) => h.lines.some((l) => l.newNo !== null)));
const lnWidth = computed(() => {
  const max = props.file.hunks.reduce((n, h) => Math.max(n, h.oldStart + h.oldLines, h.newStart + h.newLines), 1);
  return { '--lnw': `${String(max).length}ch` };
});
const gutterSpan = computed(() => Number(showOld.value) + Number(showNew.value) + 1);

const hunks = computed(() =>
  props.file.hunks.map((h, hi) => {
    const fk = `${props.fkey}:${hi}`;
    const folded = Boolean(state.folded[fk]);
    const t = toks.value?.[hi] ?? null;
    return {
      fk,
      folded,
      title: hunkTitle(h),
      hidden: hiddenAbove(props.file.hunks, hi),
      uni: folded || split.value ? [] : unifiedRows(h, t, prefs.words),
      spl: folded || !split.value ? [] : splitRows(h, t, prefs.words),
    };
  }),
);

function onKey(e: KeyboardEvent, fk: string) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    toggleFold(fk);
  }
}
</script>

<template>
  <table v-if="!split" class="diff uni" :style="lnWidth">
    <colgroup>
      <col v-if="showOld" class="cl" />
      <col v-if="showNew" class="cl" />
      <col class="cm" />
      <col />
    </colgroup>
    <tbody v-for="h in hunks" :key="h.fk">
      <tr class="hk" tabindex="0" role="button" :aria-expanded="!h.folded" @click="toggleFold(h.fk)" @keydown="onKey($event, h.fk)">
        <td class="ln" :colspan="gutterSpan">
          <span class="tw">{{ h.folded ? '▸' : '▾' }}</span>
        </td>
        <td class="code">
          {{ h.title }}<span v-if="h.hidden > 0" class="hid">{{ h.hidden }} unchanged lines above</span>
        </td>
      </tr>
      <tr v-for="(r, ri) in h.uni" :key="ri" :class="r.kind">
        <td v-if="showOld" class="ln">{{ r.o ?? '' }}</td>
        <td v-if="showNew" class="ln">{{ r.n ?? '' }}</td>
        <td class="mk">{{ r.kind === 'add' ? '+' : r.kind === 'del' ? '−' : '' }}</td>
        <td class="code"><CodeText :code="r.code" /></td>
      </tr>
    </tbody>
  </table>
  <table v-else class="diff spl" :style="lnWidth">
    <colgroup>
      <col class="cl" />
      <col class="cm" />
      <col />
      <col class="cl" />
      <col class="cm" />
      <col />
    </colgroup>
    <tbody v-for="h in hunks" :key="h.fk">
      <tr class="hk" tabindex="0" role="button" :aria-expanded="!h.folded" @click="toggleFold(h.fk)" @keydown="onKey($event, h.fk)">
        <td class="ln" colspan="2">
          <span class="tw">{{ h.folded ? '▸' : '▾' }}</span>
        </td>
        <td class="code" colspan="4">
          {{ h.title }}<span v-if="h.hidden > 0" class="hid">{{ h.hidden }} unchanged lines above</span>
        </td>
      </tr>
      <tr v-for="(r, ri) in h.spl" :key="ri">
        <template v-for="(c, side) in [r.l, r.r]" :key="side">
          <td :class="['ln', c.kind]">{{ c.no ?? '' }}</td>
          <td :class="['mk', c.kind]">{{ c.kind === 'add' ? '+' : c.kind === 'del' ? '−' : '' }}</td>
          <td :class="['code', c.kind]"><CodeText v-if="c.kind !== 'empty'" :code="c.code" /></td>
        </template>
      </tr>
    </tbody>
  </table>
</template>
