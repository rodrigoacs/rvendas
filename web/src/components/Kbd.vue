<script setup>
// A tecla de um atalho dentro de botão ou dica. Some em tela de toque, onde não há teclado físico.
import { SHORTCUTS } from '../composables/useShortcuts.js';

defineProps({ action: { type: String, required: true } });
</script>

<template>
  <UKbd>{{ SHORTCUTS[action].label }}</UKbd>
</template>
