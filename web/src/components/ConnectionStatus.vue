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
  if (!online.value || failed.value) return { color: 'error', text: 'Sem conexão' };
  const avg = times.value.reduce((a, b) => a + b, 0) / (times.value.length || 1);
  return times.value.length && avg > 1000 ? { color: 'warning', text: 'Lento' } : { color: 'success', text: 'Online' };
});
</script>

<template>
  <UBadge :color="state.color" role="status">{{ state.text }}</UBadge>
</template>
