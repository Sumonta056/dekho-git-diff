<script setup lang="ts">
import { setBranches, state } from '../composables/useReview.ts';

const branches = () => state.repo?.branches ?? [];
</script>

<template>
  <div class="blk pad">
    <span class="lbl">Branches</span>
    <div class="bsel">
      <label
        >Base
        <select :value="state.base" @change="setBranches(($event.target as HTMLSelectElement).value, state.head)">
          <option v-for="b in branches()" :key="b" :value="b">{{ b }}</option>
        </select>
      </label>
      <button
        type="button"
        class="ib"
        title="Swap base and head"
        aria-label="Swap base and head"
        @click="setBranches(state.head, state.base)"
      >
        ⇄
      </button>
      <label
        >Head
        <select :value="state.head" @change="setBranches(state.base, ($event.target as HTMLSelectElement).value)">
          <option v-for="b in branches()" :key="b" :value="b">{{ b }}</option>
        </select>
      </label>
    </div>
  </div>
</template>
