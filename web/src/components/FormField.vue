<script setup>
// Rótulo visível + campo + erro da API. O campo vem no slot e recebe `id` e os atributos de acessibilidade.
import { useId } from 'vue';

defineProps({ label: { type: String, required: true }, error: String, hint: String });
const id = useId();
</script>

<template>
  <div class="field">
    <label :for="id">{{ label }}</label>
    <slot
      :id="id"
      :invalid="error ? 'true' : undefined"
      :describedby="error ? `${id}-error` : hint ? `${id}-hint` : undefined"
    />
    <p v-if="error" :id="`${id}-error`" class="error">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="hint">{{ hint }}</p>
  </div>
</template>
