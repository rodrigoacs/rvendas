<script setup>
// Os três números do dia na Nova venda: quanto a loja já vendeu hoje, quantas vendas e o ticket
// médio. Vêm do mesmo cálculo do fechamento de caixa.
import { computed } from 'vue';
import { api } from '../api/client.js';
import { money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const day = useLoader(() => api.get('/orders/cash-closing'));
const totals = computed(() => day.data.value?.totals);
const average = computed(() => (totals.value?.orders ? totals.value.total / totals.value.orders : null));
</script>

<template>
  <section class="day" aria-label="Vendas de hoje" :aria-busy="day.loading.value">
    <p v-if="day.error.value" class="block-box muted wide">
      Não deu para carregar o resumo do dia.
      <UButton variant="link" @click="day.reload">Tentar de novo</UButton>
    </p>
    <template v-else>
      <div class="block-box lead">
        <p class="label">Vendido hoje{{ day.data.value?.branch ? `, loja ${day.data.value.branch}` : '' }}</p>
        <p class="value num">{{ totals ? money(totals.total) : '...' }}</p>
      </div>
      <div class="block-box">
        <p class="label">Vendas</p>
        <p class="value num">{{ totals ? totals.orders : '...' }}</p>
      </div>
      <div class="block-box">
        <p class="label">Ticket médio</p>
        <p class="value num">{{ totals ? (average == null ? '—' : money(average)) : '...' }}</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
/* O vendido é o número que importa: cartão mais largo e valor maior; os outros dois o explicam. */
.day {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.day .block-box {
  margin: 0;
}
.wide {
  grid-column: 1 / -1;
}
.label {
  margin: 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}
.value {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  color: var(--text);
}
.lead .value {
  font-size: 2rem;
  line-height: 1.15;
}
@media (max-width: 699px) {
  .day {
    grid-template-columns: 1fr 1fr;
  }
  .lead {
    grid-column: 1 / -1;
  }
}
</style>
