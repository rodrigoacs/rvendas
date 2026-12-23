<script setup>
// Barra no pé do conteúdo com os atalhos da tela, como nos PDVs. Cada item também é botão,
// para quem usa o mouse. Só aparece no computador (tela larga com mouse).
import Kbd from './Kbd.vue';

// [{ action: 'product', text: 'Produto', run: () => ..., disabled?: boolean }]
defineProps({ items: { type: Array, required: true } });
</script>

<template>
  <nav class="shortcut-bar" aria-label="Atalhos de teclado">
    <UButton v-for="i in items" :key="i.action" variant="ghost" :disabled="i.disabled" @click="i.run()">
      <Kbd :action="i.action" /> {{ i.text }}
    </UButton>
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
  padding: 6px;
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--card-line), 0 6px 18px rgb(0 0 0 / 0.08); /* flutua sobre a lista enquanto ela rola */
}
.shortcut-bar button {
  min-height: 32px;
  padding-inline: var(--space-2);
}
@media (max-width: 899px), (hover: none) {
  .shortcut-bar {
    display: none;
  }
}
</style>
