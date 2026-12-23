<script setup>
// Curva ABC do período, com os filtros do painel. As duas barras mostram a ideia da curva de
// uma olhada: poucos produtos (A) fazem a maior parte do faturamento. As classes filtram a tabela.
import { computed, ref, watch } from 'vue';
import { api, apiUrl } from '../api/client.js';
import { money, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import LoadState from './LoadState.vue';
import Pagination from './Pagination.vue';

const props = defineProps({ query: { type: Object, required: true } });

const CLASSES = {
  A: 'Fazem 80% do faturamento: não podem faltar.',
  B: 'Os próximos 15%: vale manter, sem estoque alto.',
  C: 'Os últimos 5%: candidatos a sair do mix.',
};
const abcClass = ref('');
const page = ref(1);
watch([() => props.query, abcClass], () => (page.value = 1));
const params = computed(() => ({ ...props.query, ...(abcClass.value && { class: abcClass.value }) }));
const abc = useLoader(() => api.get(`/analytics/abc?${new URLSearchParams({ ...params.value, page: page.value, per_page: 10 })}`), {
  watchSource: () => [params.value, page.value],
});

const share = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const share1 = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const int = new Intl.NumberFormat('pt-BR');

// Participação de cada classe no total de produtos e no faturamento.
const split = computed(() => {
  const classes = abc.data.value?.classes ?? [];
  const products = classes.reduce((t, c) => t + c.products, 0);
  const revenue = classes.reduce((t, c) => t + Number(c.revenue), 0);
  return classes.map((c) => ({
    ...c,
    productShare: products ? c.products / products : 0,
    revenueShare: revenue ? Number(c.revenue) / revenue : 0,
  }));
});
const headline = computed(() => {
  const a = split.value.find((c) => c.class === 'A');
  return a && `${int.format(a.products)} produtos, ${share.format(a.productShare)} dos vendidos, fazem ${share.format(a.revenueShare)} do faturamento.`;
});
const bars = computed(() => [
  { label: 'Produtos', key: 'productShare' },
  { label: 'Faturamento', key: 'revenueShare' },
]);
const csv = computed(() => apiUrl('/analytics/abc.csv', params.value));
</script>

<template>
  <LoadState
    :loading="abc.loading.value && !abc.data.value"
    :error="abc.error.value"
    :empty="abc.data.value?.classes.length === 0"
    empty-message="Nenhuma venda no período: escolha um período maior para ver a curva."
    @retry="abc.reload"
  >
    <template v-if="abc.data.value">
      <p class="headline">{{ headline }}</p>

      <!-- Uma barra por medida, dividida nas três classes; o texto ao lado dá os números. -->
      <div class="split" role="img" :aria-label="split.map((c) => `Classe ${c.class}: ${share.format(c.productShare)} dos produtos e ${share.format(c.revenueShare)} do faturamento`).join('. ')">
        <div v-for="b in bars" :key="b.key" class="split-row">
          <span class="split-label">{{ b.label }}</span>
          <span class="split-bar">
            <span
              v-for="c in split"
              :key="c.class"
              class="segment"
              :class="`rank-${c.class}`"
              :style="{ flexGrow: c[b.key], minWidth: c[b.key] > 0 ? '4px' : 0 }"
            ><span v-if="c[b.key] >= 0.12">{{ c.class }} {{ share.format(c[b.key]) }}</span></span>
          </span>
        </div>
      </div>

      <div class="classes" role="group" aria-label="Mostrar na tabela">
        <button type="button" :aria-pressed="abcClass === ''" @click="abcClass = ''">
          <strong>Todos</strong><small>{{ int.format(split.reduce((t, c) => t + c.products, 0)) }} produtos</small>
        </button>
        <button v-for="c in split" :key="c.class" type="button" :aria-pressed="abcClass === c.class" @click="abcClass = c.class">
          <strong><span class="swatch" :class="`rank-${c.class}`" aria-hidden="true" /> Classe {{ c.class }}</strong>
          <small>{{ int.format(c.products) }} produtos · {{ money(c.revenue) }}</small>
          <small class="why">{{ CLASSES[c.class] }}</small>
        </button>
      </div>

      <div class="table-head">
        <p class="muted">{{ int.format(abc.data.value.total) }} produtos{{ abcClass ? ` na classe ${abcClass}` : '' }}, do que mais faturou para o que menos faturou.</p>
        <UButton :href="csv" external download>Exportar CSV</UButton>
      </div>
      <div class="table-scroll" :class="{ stale: abc.loading.value }">
        <table v-stack="'Produto'">
          <thead>
            <tr><th class="right">Nº</th><th>Produto</th><th>Classe</th><th class="right">Faturamento</th><th class="right wide-only">Participação</th><th class="right wide-only">Acumulado</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in abc.data.value.items" :key="p.id">
              <td class="right num">{{ p.rank }}</td>
              <td><RouterLink :to="{ name: 'product', params: { id: p.id } }">{{ withBrand(p) }}</RouterLink></td>
              <td><span class="swatch" :class="`rank-${p.class}`" aria-hidden="true" /> {{ p.class }}</td>
              <td class="right num">{{ money(p.revenue) }}</td>
              <td class="right num wide-only">{{ share1.format(p.share) }}</td>
              <td class="right num wide-only">{{ share1.format(p.cumulative) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pagination :page="abc.data.value.page" :per-page="abc.data.value.per_page" :total="abc.data.value.total" @go="(p) => (page = p)" />
    </template>
  </LoadState>
</template>

<style scoped>
.headline {
  font-size: 1.15rem;
  font-weight: 600;
  margin-bottom: var(--space-3);
}
.split {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.split-row {
  display: grid;
  grid-template-columns: 6.5rem 1fr;
  align-items: center;
  gap: var(--space-2);
}
.split-label {
  color: var(--text-muted);
  font-size: 0.9rem;
}
/* Segmentos separados por 2px do fundo: os tons vizinhos não se fundem. */
.split-bar {
  display: flex;
  gap: 2px;
  height: 2rem;
}
.segment {
  display: flex;
  align-items: center;
  padding: 0 var(--space-2);
  overflow: hidden;
  white-space: nowrap;
  font-size: 0.85rem;
  font-weight: 600;
}
.segment:first-child {
  border-radius: 4px 0 0 4px;
}
.segment:last-child {
  border-radius: 0 4px 4px 0;
}
.rank-A {
  background: var(--rank-1);
  color: var(--on-button);
}
.rank-B {
  background: var(--rank-2);
  color: var(--on-button);
}
.rank-C {
  background: var(--rank-3);
  color: var(--text);
}
.swatch {
  display: inline-block;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 2px;
  vertical-align: -0.05em;
}
.classes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.classes button {
  border-color: var(--border-light);
  background: var(--surface);
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  gap: 2px;
  padding: var(--space-2) var(--space-3);
  white-space: normal;
  text-align: left;
  font-weight: 400;
}
.classes button[aria-pressed='true'] {
  border-color: var(--text);
  box-shadow: inset 0 0 0 1px var(--text);
  background: var(--tint-light);
}
.classes small {
  color: var(--text-muted);
  font-size: 0.85rem;
}
.classes .why {
  color: var(--text);
}
.table-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}
.table-head p {
  margin: 0;
}
.stale {
  opacity: 0.55;
}
</style>
