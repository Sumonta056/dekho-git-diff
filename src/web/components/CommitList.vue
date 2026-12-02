<script setup lang="ts">
import { computed } from 'vue';
import { setCommit, state } from '../composables/useReview.ts';
import { relTime } from '../format.ts';

const props = defineProps<{ now: number }>();
const commits = computed(() => state.compare?.commits ?? []);
const isOn = (sha: string) => state.commit === sha || state.commit === commits.value.find((c) => c.sha === sha)?.shortSha;
</script>

<template>
  <div v-if="commits.length" class="blk pad">
    <span class="lbl">Commits</span>
    <div class="clist">
      <button type="button" :class="['ci', { on: !state.commit }]" :aria-pressed="!state.commit" @click="setCommit(null)">
        <b>All {{ commits.length }} commit{{ commits.length > 1 ? 's' : '' }}</b
        ><small>Combined diff</small>
      </button>
      <button
        v-for="c in commits"
        :key="c.sha"
        type="button"
        :class="['ci', { on: isOn(c.sha) }]"
        :aria-pressed="isOn(c.sha)"
        @click="setCommit(c.sha)"
      >
        <b>{{ c.subject }}</b><small
          ><code>{{ c.shortSha }}</code> · {{ c.author }} · {{ relTime(c.date, props.now) }}</small
        >
      </button>
    </div>
  </div>
</template>
