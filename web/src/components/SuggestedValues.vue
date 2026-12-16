<script setup>
// Opções já cadastradas num campo de texto (marca, unidade, cidade, bairro), ligadas ao campo pelo
// atributo `list`. É só sugestão: digitar um valor novo continua valendo, então uma falha ao
// carregar deixa o campo como estava, sem lista.
import { api } from '../api/client.js';
import { useLoader } from '../composables/useLoader.js';

const { id, field } = defineProps({ id: { type: String, required: true }, field: { type: String, required: true } });
const values = useLoader(() => api.get(`/suggestions/${field}`));
</script>

<template>
  <datalist :id="id">
    <option v-for="v in values.data.value" :key="v" :value="v" />
  </datalist>
</template>
