<script setup>
// Filtro "Loja" das listas e relatórios do admin: vazio = todas as lojas.
import { useId } from 'vue';
import { api } from '../api/client.js';
import { useLoader } from '../composables/useLoader.js';

const model = defineModel({ type: [String, Number], default: '' });
const id = useId();
const branches = useLoader(() => api.get('/branches'));
</script>

<template>
  <div class="field">
    <label :for="id">Loja</label>
    <select :id="id" v-model="model">
      <option value="">Todas</option>
      <option v-for="b in branches.data.value" :key="b.id" :value="b.id">{{ b.name }}</option>
    </select>
  </div>
</template>
