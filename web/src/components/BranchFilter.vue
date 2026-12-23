<script setup>
// Filtro "Loja" das listas e relatórios do admin: vazio = todas as lojas.
import { computed, useId } from 'vue';
import { api } from '../api/client.js';
import { useLoader } from '../composables/useLoader.js';
import AppSelect from './AppSelect.vue';

const model = defineModel({ type: [String, Number], default: '' });
const id = useId();
const branches = useLoader(() => api.get('/branches'));
const options = computed(() => [{ value: '', label: 'Todas' }, ...(branches.data.value ?? []).map((b) => ({ value: b.id, label: b.name }))]);
</script>

<template>
  <div class="field">
    <label :for="id">Loja</label>
    <AppSelect :id="id" v-model="model" :items="options" />
  </div>
</template>
