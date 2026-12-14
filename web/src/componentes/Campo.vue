<script setup>
// Rótulo visível + campo + erro da API. O campo vem no slot e recebe `id` e os atributos de acessibilidade.
import { useId } from 'vue';

defineProps({ rotulo: { type: String, required: true }, erro: String, dica: String });
const id = useId();
</script>

<template>
  <div class="campo">
    <label :for="id">{{ rotulo }}</label>
    <slot
      :id="id"
      :invalido="erro ? 'true' : undefined"
      :descrito="erro ? `${id}-erro` : dica ? `${id}-dica` : undefined"
    />
    <p v-if="erro" :id="`${id}-erro`" class="erro">{{ erro }}</p>
    <p v-else-if="dica" :id="`${id}-dica`" class="dica">{{ dica }}</p>
  </div>
</template>
