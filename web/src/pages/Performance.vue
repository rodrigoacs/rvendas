<script setup>
// Painel de desempenho (admin): vendas do SIC e do RVendas juntas. Os filtros ficam na URL, então
// o voltar do navegador desfaz o último clique e o endereço pode ser mandado para alguém.
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import BarList from '../components/BarList.vue';
import LoadState from '../components/LoadState.vue';
import TrendChart from '../components/TrendChart.vue';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const route = useRoute();
const router = useRouter();
const KEYS = ['from', 'to', 'seller', 'brand', 'product_id', 'customer_id'];
const query = computed(() => Object.fromEntries(KEYS.filter((k) => route.query[k]).map((k) => [k, route.query[k]])));
const board = useLoader(() => api.get(`/analytics?${new URLSearchParams(query.value)}`), { watchSource: () => query.value });
const d = computed(() => board.data.value);

/** Troca filtros mantendo os outros; null tira o filtro. */
function setFilters(changes) {
  const next = { ...query.value, ...changes };
  for (const k of Object.keys(next)) if (next[k] === null || next[k] === '') delete next[k];
  router.push({ query: next });
}
// Clicar de novo no que já está filtrado tira o filtro.
const toggle = (key, value) => setFilters({ [key]: String(query.value[key]) === String(value) ? null : value });

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (date) => Date.parse(`${date}T00:00:00Z`);
// Atalhos contados a partir da última venda registrada, não de hoje.
const presets = computed(() => {
  if (!d.value) return [];
  const { first, last } = d.value.range;
  const year = last.slice(0, 4);
  return [
    ['30 dias', iso(ms(last) - 29 * DAY), last],
    ['90 dias', iso(ms(last) - 89 * DAY), last],
    ['12 meses', iso(ms(last) - 364 * DAY), last],
    [`${year}`, `${year}-01-01`, last],
    [`${year - 1}`, `${year - 1}-01-01`, `${year - 1}-12-31`],
    ['Tudo', first, last],
  ].map(([label, from, to]) => ({ label, from, to }));
});
const isPreset = (p) => d.value && d.value.filters.from === p.from && d.value.filters.to === p.to;

const dateBr = (date) => (date ? new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR') : '');
const int = new Intl.NumberFormat('pt-BR');
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const share = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

// Variação sobre o período anterior; sem base para comparar, não mostra nada.
function delta(now, before) {
  if (!before) return null;
  const change = now / before - 1;
  return { text: pct.format(change), up: change > 0, down: change < 0 };
}
const ticket = (t) => (t.sales ? t.revenue / t.sales : 0);
const facts = computed(() => {
  if (!d.value) return [];
  const t = d.value.totals;
  const p = d.value.previous;
  return [
    { label: 'vendas', value: int.format(t.sales), delta: delta(t.sales, p.sales) },
    { label: 'ticket médio', value: money(ticket(t)), delta: delta(ticket(t), ticket(p)) },
    { label: 'clientes identificados', value: int.format(t.customers), delta: delta(t.customers, p.customers) },
    { label: 'itens vendidos', value: int.format(t.items), delta: delta(t.items, p.items) },
  ];
});
const revenueDelta = computed(() => d.value && delta(d.value.totals.revenue, d.value.previous.revenue));

const WEEKDAYS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const lists = computed(() => {
  if (!d.value) return {};
  return {
    products: d.value.products.map((p) => ({ key: p.id, label: withBrand(p), detail: qty(p.quantity, p.unit), value: p.revenue })),
    brands: d.value.brands.map((b) => ({ key: b.name, label: b.name, detail: `${b.products} produtos`, value: b.revenue })),
    sellers: d.value.sellers.map((s) => ({
      key: s.name ?? '', label: s.name ?? 'Sem vendedor', detail: `${int.format(s.sales)} vendas`, value: s.revenue, pickable: !!s.name,
    })),
    weekdays: d.value.weekdays.map((w) => ({ key: w.day, label: WEEKDAYS[w.day], detail: `${int.format(w.sales)} vendas`, value: w.revenue })),
    customers: d.value.customers.map((c) => ({
      key: c.id, label: c.name, detail: `${c.sales} compras, a última em ${dateBr(c.last_sale)}`, value: c.revenue,
    })),
  };
});

// Os filtros por item clicado, com o nome, para mostrar e tirar.
const chips = computed(() => {
  const f = d.value?.filters ?? {};
  return [
    f.seller && { key: 'seller', label: `Vendedor: ${f.seller}` },
    f.brand && { key: 'brand', label: `Marca: ${f.brand}` },
    f.product_id && { key: 'product_id', label: `Produto: ${f.product_name ?? f.product_id}` },
    f.customer_id && { key: 'customer_id', label: `Cliente: ${f.customer_name ?? f.customer_id}` },
  ].filter(Boolean);
});

const abc = computed(() => {
  const a = d.value?.abc;
  if (!a?.products_sold) return null;
  return { ...a, share: share.format(a.products_80 / a.products_sold) };
});
const best = computed(() => {
  const days = d.value?.weekdays ?? [];
  return days.length ? days.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : null;
});
</script>

<template>
  <div class="page-header">
    <h1>Desempenho</h1>
  </div>

  <form class="period" @submit.prevent>
    <div class="presets" role="group" aria-label="Período">
      <button
        v-for="p in presets"
        :key="p.label"
        type="button"
        :class="{ on: isPreset(p) }"
        :aria-pressed="isPreset(p)"
        @click="setFilters({ from: p.from, to: p.to })"
      >{{ p.label }}</button>
    </div>
    <div class="dates">
      <div class="field"><label for="bi-from">De</label><input id="bi-from" type="date" :value="d?.filters.from" @change="setFilters({ from: $event.target.value })" /></div>
      <div class="field"><label for="bi-to">Até</label><input id="bi-to" type="date" :value="d?.filters.to" @change="setFilters({ to: $event.target.value })" /></div>
    </div>
  </form>
  <div v-if="chips.length" class="chips">
    <span class="muted">Filtrando por</span>
    <button v-for="c in chips" :key="c.key" type="button" class="chip" :aria-label="`Tirar filtro ${c.label}`" @click="setFilters({ [c.key]: null })">
      {{ c.label }} <span aria-hidden="true">×</span>
    </button>
    <button type="button" class="link" @click="setFilters({ seller: null, brand: null, product_id: null, customer_id: null })">Limpar filtros</button>
  </div>

  <LoadState :loading="board.loading.value && !d" :error="board.error.value" @retry="board.reload">
    <div v-if="d" class="board" :class="{ stale: board.loading.value }" :aria-busy="board.loading.value">
      <section class="hero block">
        <p class="muted range">{{ dateBr(d.filters.from) }} a {{ dateBr(d.filters.to) }}</p>
        <p class="revenue num">{{ money(d.totals.revenue) }}</p>
        <p class="compare">
          faturados<template v-if="revenueDelta">,
            <strong :class="{ up: revenueDelta.up, down: revenueDelta.down }">{{ revenueDelta.text }}</strong>
            sobre {{ dateBr(d.previous.from) }} a {{ dateBr(d.previous.to) }} ({{ money(d.previous.revenue) }})
          </template>
        </p>
        <dl class="facts-row">
          <div v-for="f in facts" :key="f.label">
            <dt>{{ f.label }}</dt>
            <dd class="num">{{ f.value }} <small v-if="f.delta" :class="{ up: f.delta.up, down: f.delta.down }">{{ f.delta.text }}</small></dd>
          </div>
        </dl>
        <TrendChart :points="d.series" :granularity="d.granularity" label="Faturamento no período" />
      </section>

      <p v-if="abc" class="insight">
        <strong>{{ int.format(abc.products_80) }} produtos</strong> ({{ abc.share }} dos {{ int.format(abc.products_sold) }} vendidos no período)
        fazem 80% do faturamento.
        <template v-if="best"> {{ WEEKDAYS[best.day] }} é o dia que mais vende.</template>
      </p>

      <div class="grid">
        <section class="block">
          <h2>Produtos que mais faturam</h2>
          <BarList :items="lists.products" :format="money" :selected="query.product_id" pickable @pick="(i) => toggle('product_id', i.key)" />
        </section>
        <section class="block">
          <h2>Marcas</h2>
          <BarList :items="lists.brands" :format="money" :selected="query.brand" pickable empty="Nenhuma venda de produto com marca." @pick="(i) => toggle('brand', i.key)" />
        </section>
        <section class="block">
          <h2>Vendedores</h2>
          <BarList :items="lists.sellers" :format="money" :selected="query.seller" pickable @pick="(i) => toggle('seller', i.key)" />
        </section>
        <section class="block">
          <h2>Dia da semana</h2>
          <BarList :items="lists.weekdays" :format="money" />
        </section>
        <section class="block">
          <h2>Clientes que mais compram</h2>
          <BarList :items="lists.customers" :format="money" :selected="query.customer_id" pickable empty="Nenhuma venda com cliente identificado." @pick="(i) => toggle('customer_id', i.key)" />
        </section>
        <section class="block">
          <h2>Clientes para reativar</h2>
          <p class="muted hint">Compraram 3 vezes ou mais e estão há mais de 3 meses sem comprar.</p>
          <p v-if="!d.dormant.length" class="muted">Ninguém sumido com esses filtros.</p>
          <ul v-else class="dormant">
            <li v-for="c in d.dormant" :key="c.id">
              <RouterLink :to="{ name: 'customer', params: { id: c.id } }">{{ c.name }}</RouterLink>
              <small class="muted">{{ c.sales }} compras · última em {{ dateBr(c.last_sale) }}<template v-if="c.revenue"> · {{ money(c.revenue) }} no último ano</template></small>
            </li>
          </ul>
        </section>
      </div>
      <p class="muted source">Inclui o histórico de vendas do sistema antigo e as vendas finalizadas no RVendas.</p>
    </div>
  </LoadState>
</template>

<style scoped>
.period {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--space-2) var(--space-3);
  margin-bottom: var(--space-2);
}
.presets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.presets button.on {
  background: var(--button-bg);
  color: var(--on-button);
  border-color: var(--button-bg);
}
.dates {
  display: flex;
  gap: var(--space-2);
}
.dates .field {
  margin: 0;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.chip {
  min-height: 36px;
  border-radius: 18px;
  background: var(--tint-light);
  border-color: var(--tint);
}
.board.stale {
  opacity: 0.55;
  transition: opacity 0.2s;
}
.hero .range {
  margin: 0;
}
/* O número que o dono procura primeiro: o faturamento do período. */
.revenue {
  margin: 0;
  font-size: clamp(2.2rem, 6vw, 3.4rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.1;
}
.compare {
  margin: var(--space-1) 0 var(--space-3);
}
.up {
  color: var(--ok);
}
.down {
  color: var(--error);
}
.facts-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--space-2) var(--space-3);
  margin: 0 0 var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-light);
}
.facts-row dt {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.facts-row dd {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
}
.facts-row small {
  font-size: 0.85rem;
  font-weight: 600;
}
.insight {
  margin: var(--space-3) 0;
  font-size: 1.05rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
  gap: var(--space-3);
  align-items: start;
}
.grid .block {
  margin: 0;
}
.grid h2 {
  font-size: 1.1rem;
  margin-bottom: var(--space-2);
}
.hint {
  font-size: 0.9rem;
}
.dormant {
  list-style: none;
  margin: 0;
  padding: 0;
}
.dormant li {
  display: flex;
  flex-direction: column;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--border-light);
}
.dormant small {
  font-size: 0.85rem;
}
.source {
  margin-top: var(--space-3);
  font-size: 0.9rem;
}
@media (prefers-reduced-motion: reduce) {
  .board.stale {
    transition: none;
  }
}
</style>
