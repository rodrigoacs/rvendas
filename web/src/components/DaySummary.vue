<script setup>
// Faixa do dia na tela de Nova venda: quanto a loja já vendeu hoje, para o balcão acompanhar o
// movimento sem abrir o fechamento. Os números vêm do mesmo cálculo do fechamento de caixa.
import { computed } from 'vue';
import { api } from '../api/client.js';
import { money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const day = useLoader(() => api.get('/orders/cash-closing'));
const totals = computed(() => day.data.value?.totals);
const average = computed(() => (totals.value?.orders ? totals.value.total / totals.value.orders : null));
</script>

<template>
  <section class="day" aria-labelledby="day-title" :aria-busy="day.loading.value">
    <div class="day-head">
      <h2 id="day-title">Hoje{{ day.data.value?.branch ? `, loja ${day.data.value.branch}` : '' }}</h2>
      <RouterLink :to="{ name: 'cash-closing' }" target="_blank">Fechamento do dia</RouterLink>
    </div>
    <p v-if="day.loading.value && !totals" class="muted">Carregando o resumo do dia...</p>
    <p v-else-if="day.error.value" class="muted">
      Não deu para carregar o resumo do dia.
      <button type="button" class="link" @click="day.reload">Tentar de novo</button>
    </p>
    <p v-else-if="!totals.orders" class="muted">Nenhuma venda finalizada hoje ainda.</p>
    <dl v-else class="figures num">
      <div class="lead">
        <dt>Vendido</dt>
        <dd>{{ money(totals.total) }}</dd>
      </div>
      <div>
        <dt>Vendas</dt>
        <dd>{{ totals.orders }}</dd>
      </div>
      <div>
        <dt>Ticket médio</dt>
        <dd>{{ money(average) }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
/* Uma faixa só, sem cartões: os números são contexto, a ação da tela continua sendo Começar venda. */
.day {
  background: var(--surface);
  border: 1px solid var(--border-light);
  border-radius: var(--radius);
  padding: var(--space-3);
  margin-bottom: var(--space-4);
  min-height: 7.5rem; /* reserva a altura: a lista abaixo não pula quando os números chegam */
}
.day-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-2);
}
.day-head h2 {
  margin: 0;
  font-size: 1rem;
}
.day-head a {
  min-height: var(--target);
  display: inline-flex;
  align-items: center;
}
.figures {
  display: grid;
  grid-template-columns: 2fr 1fr 1fr;
  margin: 0;
}
.figures div {
  padding: 0 var(--space-3);
  border-left: 1px solid var(--border-light);
}
.figures div:first-child {
  padding-left: 0;
  border-left: none;
}
.figures dt {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.figures dd {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 600;
}
/* O valor vendido é o número que importa: maior, os outros dois o explicam. */
.figures .lead dd {
  font-size: 2rem;
  font-weight: 700;
  line-height: 1.1;
}
@media (max-width: 699px) {
  .figures {
    grid-template-columns: 1fr 1fr;
    row-gap: var(--space-2);
  }
  .figures .lead {
    grid-column: 1 / -1;
  }
  .figures div:nth-child(2) {
    padding-left: 0;
    border-left: none;
  }
}
</style>
