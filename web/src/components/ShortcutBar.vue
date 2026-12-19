<script setup>
// Barra escura no pé do conteúdo com os atalhos da tela, como nos PDVs. Cada item também é botão,
// para quem usa o mouse. Só aparece no computador (tela larga com mouse).
import { SHORTCUTS } from '../composables/useShortcuts.js';

// [{ action: 'product', text: 'Produto', run: () => ..., disabled?: boolean }]
defineProps({ items: { type: Array, required: true } });
</script>

<template>
  <nav class="shortcut-bar" aria-label="Atalhos de teclado">
    <button v-for="i in items" :key="i.action" type="button" :disabled="i.disabled" @click="i.run()">
      <kbd>{{ SHORTCUTS[i.action].label }}</kbd> {{ i.text }}
    </button>
  </nav>
</template>

<style scoped>
.shortcut-bar {
  position: sticky;
  bottom: var(--space-3);
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-4);
  padding: var(--space-1);
  border-radius: var(--radius);
  background: var(--plate);
}
.shortcut-bar button {
  min-height: 2.25rem;
  background: none;
  color: var(--on-plate);
  font-weight: 500;
}
.shortcut-bar button:hover:not(:disabled) {
  background: rgb(255 255 255 / 0.12);
  color: var(--on-plate);
}
.shortcut-bar button:focus-visible {
  outline: 2px solid var(--on-plate);
  outline-offset: -2px;
}
/* A tecla na cor de destaque da loja (D7); sem ela, o claro do painel. */
kbd {
  font: inherit;
  font-weight: 700;
  color: var(--brand-accent);
}
@media (max-width: 899px), (hover: none) {
  .shortcut-bar {
    display: none;
  }
}
</style>
