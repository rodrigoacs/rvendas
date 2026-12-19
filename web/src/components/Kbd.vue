<script setup>
// A tecla de um atalho dentro de botão ou dica. Some em tela de toque, onde não há teclado físico.
import { SHORTCUTS } from '../composables/useShortcuts.js';

defineProps({ action: { type: String, required: true } });
</script>

<template>
  <kbd class="kbd">{{ SHORTCUTS[action].label }}</kbd>
</template>

<style scoped>
.kbd {
  font: inherit;
  font-size: 0.765rem;
  font-weight: 600;
  line-height: 1;
  padding: 0.25em 0.45em;
  border: 1px solid currentColor;
  border-radius: 6px;
  opacity: 0.85;
}
@media (hover: none) {
  .kbd {
    display: none;
  }
}
</style>
