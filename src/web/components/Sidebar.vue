<script setup lang="ts">
import { nextTick } from 'vue';
import { prefs } from '../composables/usePrefs.ts';
import { changesCount, setMode, state, view, type Mode } from '../composables/useReview.ts';
import BranchPicker from './BranchPicker.vue';
import CommitList from './CommitList.vue';
import FileTree from './FileTree.vue';
import GearIcon from './GearIcon.vue';
import SettingsPopover from './SettingsPopover.vue';

defineProps<{ age: string; pulse: boolean; connected: boolean; now: number }>();
const emit = defineEmits<{ jump: [idx: number] }>();

const modes: [Mode, string][] = [
  ['changes', 'Changes'],
  ['compare', 'Branch compare'],
];
function setOne(one: boolean) {
  prefs.one = one;
  void nextTick(() => emit('jump', state.cur));
}

const count = (m: Mode) => (m === 'changes' ? changesCount.value : state.compareCount);
</script>

<template>
  <aside v-if="!prefs.side" class="side rail">
    <button type="button" class="ib" aria-label="Show sidebar" title="Show sidebar (\)" @click="prefs.side = true">⟩</button>
    <button
      type="button"
      :class="['ib', 'gear', { on: state.settings }]"
      aria-label="View settings"
      :aria-expanded="state.settings"
      title="View settings (,)"
      @click="state.settings = !state.settings"
    >
      <GearIcon />
    </button>
    <span class="rail-n">{{ view.seen }} / {{ view.files.length }} viewed</span>
    <SettingsPopover v-if="state.settings" />
  </aside>
  <aside v-else class="side">
    <div class="sh pad">
      <div class="logo-row">
        <span class="logo"><i />dekho</span>
        <span class="ibs">
          <button
            type="button"
            :class="['ib', 'gear', { on: state.settings }]"
            aria-label="View settings"
            :aria-expanded="state.settings"
            title="View settings (,)"
            @click="state.settings = !state.settings"
          >
            <GearIcon />
          </button>
          <button type="button" class="ib" aria-label="Hide sidebar" title="Hide sidebar (\)" @click="prefs.side = false">⟨</button>
        </span>
      </div>
      <div v-if="state.repo" class="repo">
        <b>{{ state.repo.name }}</b>
        <span v-if="state.repo.branch"
          >on <code>{{ state.repo.branch }}</code></span
        >
        <span v-else>on a detached <code>HEAD</code></span>
      </div>
      <span :class="['live', { pulse, off: !connected }]" aria-live="polite">
        <i /><span
          >{{ connected ? 'Watching' : 'Reconnecting' }} · <span class="age">{{ age }}</span></span
        >
      </span>
    </div>
    <div class="smid">
      <div class="blk pad">
        <div class="seg" role="tablist" aria-label="Mode">
          <button
            v-for="[m, l] in modes"
            :key="m"
            type="button"
            role="tab"
            :aria-selected="state.mode === m"
            :class="{ on: state.mode === m }"
            @click="setMode(m)"
          >
            {{ l }}<span v-if="count(m) !== null" class="n">{{ count(m) }}</span>
          </button>
        </div>
      </div>
      <template v-if="state.mode === 'compare' && state.repo">
        <BranchPicker />
        <CommitList :now="now" />
      </template>
      <div v-if="view.files.length" class="blk pad">
        <div class="progline">
          <span>{{ view.seen }} of {{ view.files.length }} viewed</span>
          <button
            type="button"
            class="lnk vlink"
            :title="(prefs.one ? 'Show all files' : 'Show only the selected file') + ' (o)'"
            @click="setOne(!prefs.one)"
          >
            {{ prefs.one ? 'View all' : 'View one' }}
          </button>
          <span
            ><i class="pa">+{{ view.adds }}</i> <i class="pd">−{{ view.dels }}</i></span
          >
        </div>
        <div
          class="prog"
          role="progressbar"
          aria-label="Files viewed"
          aria-valuemin="0"
          :aria-valuemax="view.files.length"
          :aria-valuenow="view.seen"
        >
          <div :style="{ width: (view.seen / view.files.length) * 100 + '%' }" />
        </div>
        <span v-if="view.hidden" class="note">{{ view.hidden }} file{{ view.hidden > 1 ? 's' : '' }} hidden: whitespace changes only.</span>
      </div>
      <FileTree @jump="emit('jump', $event)" />
    </div>
    <SettingsPopover v-if="state.settings" />
  </aside>
</template>
