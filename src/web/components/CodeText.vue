<script setup lang="ts">
import type { Code } from '../rows.ts';

defineProps<{ code: Code }>();
</script>

<template>
  <template v-for="(g, gi) in code" :key="gi">
    <mark v-if="g.m"
      ><template v-for="(p, pi) in g.parts" :key="pi"
        ><span v-if="p.c" :class="p.c">{{ p.t }}</span
        ><template v-else>{{ p.t }}</template></template
      ></mark
    >
    <template v-for="(p, pi) in g.parts" v-else :key="pi"
      ><span v-if="p.c" :class="p.c">{{ p.t }}</span
      ><template v-else>{{ p.t }}</template></template
    >
  </template>
</template>
