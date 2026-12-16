<script setup>
// Faixa de filtros acima da tabela. No celular, só o slot "main" fica à vista e o resto abre
// num botão, que conta os filtros escondidos em uso: filtro esquecido não some com resultado calado.
import { onMounted, onUpdated, ref } from 'vue';

const open = ref(false);
const more = ref(null);
const active = ref(0);

function count() {
  active.value = [...(more.value?.querySelectorAll('input, select') ?? [])].filter((el) =>
    el.type === 'checkbox' ? el.checked : el.value !== '',
  ).length;
}
onMounted(count);
onUpdated(count);
</script>

<template>
  <form class="filters" @submit.prevent @input="count" @change="count">
    <slot name="main" />
    <button type="button" class="more-toggle" :aria-expanded="open" aria-controls="more-filters" @click="open = !open">
      {{ open ? 'Menos filtros' : 'Mais filtros' }}<template v-if="active && !open"> ({{ active }})</template>
    </button>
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
