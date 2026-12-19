<script setup>
// Online, lento ou sem conexão, na barra do topo. Lento: média das últimas 5 chamadas da API acima de 1 s.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { onRequestTime } from '../api/client.js';

const online = ref(navigator.onLine);
const failed = ref(false); // a última chamada nem chegou ao servidor
const times = ref([]);

onRequestTime((ms) => {
  failed.value = ms === null;
  if (ms !== null) times.value = [...times.value.slice(-4), ms];
});
const update = () => (online.value = navigator.onLine);
onMounted(() => {
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
});
onBeforeUnmount(() => {
  window.removeEventListener('online', update);
  window.removeEventListener('offline', update);
  onRequestTime(() => {});
});

const state = computed(() => {
  if (!online.value || failed.value) return { key: 'off', text: 'Sem conexão' };
  const avg = times.value.reduce((a, b) => a + b, 0) / (times.value.length || 1);
  return times.value.length && avg > 1000 ? { key: 'slow', text: 'Lento' } : { key: 'on', text: 'Online' };
});
</script>

<template>
  <span class="connection" :class="state.key" role="status">
    <span class="dot" aria-hidden="true" />{{ state.text }}
  </span>
</template>

<style scoped>
.connection {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  font-size: 0.88rem;
  color: var(--text-muted);
}
.dot {
  width: 0.5em;
  height: 0.5em;
  border-radius: 50%;
  background: var(--ok);
}
/* O texto diz o estado; a cor do ponto só reforça. Sem conexão e lento ficam com o texto escuro. */
.slow,
.off {
  color: var(--text);
  font-weight: 600;
}
.slow .dot {
  background: var(--yellow-border);
}
.off .dot {
  background: var(--error);
}
</style>
