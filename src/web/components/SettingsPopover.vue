<script setup lang="ts">
import { FONT_DEFAULT, FONT_MAX, FONT_MIN, prefs, setFontSize, SKINS, type Skin } from '../composables/usePrefs.ts';
import { refresh } from '../composables/useReview.ts';

const switches = [
  { k: 'wrap', label: 'Wrap long lines', key: 'w' },
  { k: 'ws', label: 'Hide whitespace changes', key: '' },
  { k: 'words', label: 'Highlight changed words', key: '' },
] as const;

function toggle(k: 'wrap' | 'ws' | 'words') {
  prefs[k] = !prefs[k];
  if (k === 'ws') void refresh();
}

function onSkin(e: Event) {
  prefs.skin = (e.target as HTMLSelectElement).value as Skin;
}
</script>

<template>
  <div class="pop" role="dialog" aria-label="View settings">
    <div class="pop-h"><span>View settings</span><kbd>esc</kbd></div>
    <div class="setrow">
      <span>Layout</span>
      <div class="seg sm" role="group" aria-label="Diff layout">
        <button
          type="button"
          :class="{ on: prefs.layout === 'unified' }"
          :aria-pressed="prefs.layout === 'unified'"
          @click="prefs.layout = 'unified'"
        >
          Unified
        </button>
        <button
          type="button"
          :class="{ on: prefs.layout === 'split' }"
          :aria-pressed="prefs.layout === 'split'"
          @click="prefs.layout = 'split'"
        >
          Split
        </button>
      </div>
    </div>
    <div class="setrow">
      <span>File list</span>
      <div class="seg sm" role="group" aria-label="File list">
        <button type="button" :class="{ on: prefs.tree }" :aria-pressed="prefs.tree" @click="prefs.tree = true">Tree</button>
        <button type="button" :class="{ on: !prefs.tree }" :aria-pressed="!prefs.tree" @click="prefs.tree = false">Names</button>
      </div>
    </div>
    <div class="setrow">
      <span id="lbl-size">Code size</span>
      <span class="sizes">
        <span class="step" role="group" aria-labelledby="lbl-size">
          <button type="button" aria-label="Smaller code" :disabled="prefs.fontSize <= FONT_MIN" @click="setFontSize(prefs.fontSize - 1)">
            −
          </button>
          <output aria-live="polite">{{ prefs.fontSize }}px</output>
          <button type="button" aria-label="Larger code" :disabled="prefs.fontSize >= FONT_MAX" @click="setFontSize(prefs.fontSize + 1)">
            +
          </button>
        </span>
        <button type="button" class="lnk" :disabled="prefs.fontSize === FONT_DEFAULT" @click="setFontSize(FONT_DEFAULT)">Reset</button>
      </span>
    </div>
    <button v-for="s in switches" :key="s.k" type="button" class="sw" role="switch" :aria-checked="prefs[s.k]" @click="toggle(s.k)">
      <span class="knob" />{{ s.label }}<kbd v-if="s.key">{{ s.key }}</kbd>
    </button>
    <div class="setrow">
      <label for="sel-skin">Theme</label>
      <select id="sel-skin" :value="prefs.skin" @change="onSkin">
        <option v-for="[v, l] in SKINS" :key="v" :value="v">{{ l }}</option>
      </select>
    </div>
    <div class="keys">
      <span><kbd>j</kbd><kbd>k</kbd> file</span>
      <span><kbd>v</kbd> viewed</span>
      <span><kbd>s</kbd> split</span>
      <span><kbd>w</kbd> wrap</span>
      <span><kbd>o</kbd> one/all</span>
      <span><kbd>1</kbd><kbd>2</kbd> mode</span>
      <span><kbd>[</kbd><kbd>]</kbd> commit</span>
      <span><kbd>\</kbd> sidebar</span>
      <span><kbd>,</kbd> settings</span>
      <span><kbd>⌘</kbd><kbd>=</kbd><kbd>-</kbd><kbd>0</kbd> size</span>
    </div>
  </div>
</template>
