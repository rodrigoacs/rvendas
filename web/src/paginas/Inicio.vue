<script setup>
import { onMounted, ref } from 'vue';
import { api } from '../api/cliente.js';

const status = ref('verificando...');

onMounted(async () => {
  try {
    const saude = await api.get('/saude');
    status.value = saude.banco === 'ok' ? 'API e banco no ar' : 'API no ar, banco com problema';
  } catch (erro) {
    status.value = `API indisponível: ${erro.message}`;
  }
});
</script>

<template>
  <main class="inicio">
    <h1>rvendas</h1>
    <p>Real Material</p>
    <p class="status">{{ status }}</p>
  </main>
</template>

<style scoped>
.inicio {
  padding: 2rem 1rem;
}
.status {
  color: var(--texto-suave);
}
</style>
