import { computed, onMounted, onUnmounted, ref } from 'vue';
import { API } from '../../shared/types.ts';

export function useLive(onChange: () => void) {
  const changedAt = ref(Date.now());
  const now = ref(Date.now());
  const pulse = ref(false);
  const connected = ref(true);
  let es: EventSource | null = null;
  let timer = 0;
  let debounce = 0;

  const age = computed(() => {
    const s = Math.round((now.value - changedAt.value) / 1000);
    if (s < 5) return 'updated just now';
    if (s < 60) return `updated ${s}s ago`;
    return `updated ${Math.floor(s / 60)} min ago`;
  });

  function markChanged(): void {
    changedAt.value = Date.now();
    now.value = changedAt.value;
    pulse.value = false;
    requestAnimationFrame(() => {
      pulse.value = true;
    });
  }

  onMounted(() => {
    timer = window.setInterval(() => {
      now.value = Date.now();
    }, 1000);
    es = new EventSource(API.events);
    es.addEventListener('open', () => {
      connected.value = true;
    });
    es.addEventListener('error', () => {
      connected.value = false;
    });
    es.addEventListener('change', () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(onChange, 300);
    });
  });

  onUnmounted(() => {
    window.clearInterval(timer);
    window.clearTimeout(debounce);
    es?.close();
  });

  return { age, now, pulse, connected, markChanged };
}
