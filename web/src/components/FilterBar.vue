<script setup>
// Faixa de filtros acima da tabela. No celular, só o slot "main" fica à vista e o resto abre
// num botão, que conta os filtros escondidos em uso: filtro esquecido não some com resultado calado.
import { onMounted, onUpdated, ref } from 'vue';

// collapsed: "Mais filtros" recolhido também no computador (listas com busca e atalhos à vista).
defineProps({ collapsed: Boolean });

const open = ref(false);
const more = ref(null);
const active = ref(0);

function count() {
  // data-uncounted: campo preenchido por um atalho que já aparece à vista (ex.: as datas do período).
  active.value = [...(more.value?.querySelectorAll('input:not([data-uncounted]), [data-value]:not([data-uncounted])') ?? [])].filter((el) =>
    (el.dataset.value ?? el.value) !== '',
  ).length;
}
onMounted(count);
onUpdated(count);
</script>

<template>
  <form class="filters" :class="{ collapsed }" @submit.prevent @input="count" @change="count">
    <slot name="main" />
    <UButton class="more-toggle" :aria-expanded="open" aria-controls="more-filters" @click="open = !open">
      {{ open ? 'Menos filtros' : 'Mais filtros' }}<template v-if="active && !open"> ({{ active }})</template>
      <UIcon name="i-lucide-chevron-down" class="chevron" :class="{ up: open }" />
    </UButton>
    <div id="more-filters" ref="more" class="more" :class="{ open }">
      <slot />
    </div>
  </form>
</template>

<style scoped>
/* No computador os filtros ficam todos na mesma faixa: o contêiner some do layout. */
.more {
  display: contents;
}
.more-toggle {
  display: none;
  gap: var(--space-1);
  background: var(--surface);
  color: var(--text);
  border-color: var(--border-light);
  font-weight: 500;
}
.chevron {
  width: 1rem;
  height: 1rem;
}
.chevron.up {
  transform: rotate(180deg);
}
.collapsed .more-toggle {
  display: inline-flex;
}
.collapsed .more:not(.open) {
  display: none;
}
.collapsed .more.open {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  flex: 1 1 100%;
}
@media (max-width: 700px) {
  .more-toggle {
    display: inline-flex;
    flex: 1 1 100%;
  }
  .more:not(.open) {
    display: none;
  }
}
</style>
