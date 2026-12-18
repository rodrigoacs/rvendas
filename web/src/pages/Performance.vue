<script setup>
// Painel de desempenho: vendas do SIC e do RVendas juntas, mais o estoque e a última contagem,
// em abas (Visão geral, Vendas, Produtos, Clientes, Estoque e compras, Vendedores, Formas de
// pagamento e Plano de ação). O período e os filtros valem para todas as abas. Os filtros ficam na URL: o voltar desfaz o último clique e o link reabre a
// mesma visão. Cada bloco carrega o seu endereço, então um erro num deles não derruba os outros.
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AbcCurve from '../components/AbcCurve.vue';
import BranchFilter from '../components/BranchFilter.vue';
import GoalsBlock from '../components/GoalsBlock.vue';
import HeatMatrix from '../components/HeatMatrix.vue';
import PurchaseBlock from '../components/PurchaseBlock.vue';
import BarList from '../components/BarList.vue';
import CountDivergence from '../components/CountDivergence.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import StockActions from '../components/StockActions.vue';
import TrendChart from '../components/TrendChart.vue';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const route = useRoute();
const router = useRouter();
const { isAdmin } = useSession();
const KEYS = ['from', 'to', 'seller', 'brand', 'product_id', 'customer_id', 'branch_id', 'source'];
const TABS = [
  ['geral', 'Visão geral'], ['vendas', 'Vendas'], ['produtos', 'Produtos'], ['clientes', 'Clientes'],
  ['estoque', 'Estoque e compras'], ['vendedores', 'Vendedores'], ['pagamentos', 'Formas de pagamento'], ['plano', 'Plano de ação'],
];
const tab = computed(() => (TABS.some(([k]) => k === route.query.tab) ? route.query.tab : 'geral'));
const setTab = (k) => router.replace({ query: { ...route.query, tab: k === 'geral' ? undefined : k } });
const query = computed(() => Object.fromEntries(KEYS.filter((k) => route.query[k]).map((k) => [k, route.query[k]])));
const board = useLoader(() => api.get(`/analytics?${new URLSearchParams(query.value)}`), { watchSource: () => query.value });
const d = computed(() => board.data.value);

// Estoque: o estoque é o de hoje, então só marca e produto mudam as listas; o período muda o giro.
const idleDays = computed({
  get: () => Number(route.query.idle_days) || 90,
  set: (n) => setFilters({ idle_days: n === 90 ? null : n }),
});
const stockQuery = computed(() => {
  const { from, to, brand, product_id } = query.value;
  return Object.fromEntries(Object.entries({ from, to, brand, product_id, idle_days: idleDays.value }).filter(([, v]) => v));
});
const stock = useLoader(() => api.get(`/analytics/stock?${new URLSearchParams(stockQuery.value)}`), { watchSource: () => stockQuery.value });
const stockList = ref('below_min');
const count = useLoader(() => api.get('/analytics/count'));

// Vendas de um produto ou cliente: aparecem quando um deles está filtrado.
const showSales = computed(() => !!(query.value.product_id || query.value.customer_id));
const salesPage = ref(1);
watch(query, () => (salesPage.value = 1));
const sales = useLoader(
  () => (showSales.value ? api.get(`/analytics/sales?${new URLSearchParams({ ...query.value, page: salesPage.value, per_page: 15 })}`) : null),
  { watchSource: () => [query.value, salesPage.value] },
);

/** Troca filtros mantendo os outros; null tira o filtro. */
function setFilters(changes) {
  const next = { ...route.query, ...changes };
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
const salesCount = (n) => `${int.format(n)} ${Number(n) === 1 ? 'venda' : 'vendas'}`;
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const points = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

// Variação sobre o período anterior, com seta e sinal (a cor só reforça). Sem base, nada.
function change(now, before, { absolute = false } = {}) {
  if (before == null || (!absolute && !before)) return null;
  const diff = absolute ? (now - before) * 100 : now / before - 1;
  if (!Number.isFinite(diff)) return null;
  const size = absolute ? `${points.format(Math.abs(diff))} p.p.` : pct.format(Math.abs(diff));
  return {
    text: diff > 0 ? `▲ ${size}` : diff < 0 ? `▼ ${size}` : 'igual',
    label: diff > 0 ? `subiu ${size}` : diff < 0 ? `caiu ${size}` : 'igual',
    up: diff > 0,
    down: diff < 0,
  };
}
const ticket = (t) => (t.sales ? t.revenue / t.sales : 0);
// Margem bruta só das vendas do RVendas com custo; sem elas, não há margem para mostrar.
const marginRate = (m) => (m && Number(m.revenue) > 0 ? (m.revenue - m.cost) / m.revenue : null);
const margin = computed(() => d.value && marginRate(d.value.margin));

const facts = computed(() => {
  if (!d.value) return [];
  const t = d.value.totals;
  const p = d.value.previous;
  const m = d.value.margin;
  return [
    { label: 'Vendas', value: int.format(t.sales), delta: change(t.sales, p.sales) },
    { label: 'Ticket médio', value: money(ticket(t)), delta: change(ticket(t), ticket(p)) },
    {
      label: 'Margem bruta',
      value: margin.value == null ? 'Sem custo' : pct.format(margin.value),
      delta: margin.value == null ? null : change(margin.value, marginRate(p.margin), { absolute: true }),
      note: margin.value == null
        ? 'Sem venda com custo no período.'
        : `Sobre ${money(m.revenue)} vendidos no RVendas com custo.${m.missing_cost ? ` ${m.missing_cost} vendas sem custo ficaram de fora.` : ''}`,
    },
    { label: 'Itens vendidos', value: int.format(t.items), delta: change(t.items, p.items) },
    { label: 'Clientes identificados', value: int.format(t.customers), delta: change(t.customers, p.customers) },
    { label: 'Clientes novos', value: int.format(d.value.new_customers), delta: null, note: 'Primeira compra no período.' },
  ];
});
const revenueDelta = computed(() => d.value && change(d.value.totals.revenue, d.value.previous.revenue));

// O que pede atenção: só o que tem número de verdade e uma ação na própria tela.
const attention = computed(() => {
  const s = stock.data.value?.summary;
  const c = count.data.value;
  return [
    s?.below_min && { key: 'below_min', href: '#estoque', text: `${int.format(s.below_min)} produtos no estoque mínimo ou abaixo`, action: 'Ver lista de compra' },
    s?.coverage && { key: 'coverage', href: '#estoque', text: `${int.format(s.coverage)} produtos acabam em até 15 dias`, action: 'Ver quais' },
    Number(s?.idle_value) > 0 && { key: 'idle', href: '#estoque', text: `${money(s.idle_value)} em estoque parado há ${idleDays.value} dias`, action: 'Ver parados' },
    Number(c?.losses) < 0 && { key: 'count', href: '#contagem', text: `${money(-c.losses)} faltaram na última contagem`, action: 'Ver diferenças' },
  ].filter(Boolean);
});
// O que pede atenção leva para a aba de estoque, já na lista certa.
async function act(item) {
  if (item.key !== 'count') stockList.value = item.key;
  await setTab('estoque');
  await nextTick();
  document.querySelector(item.href)?.scrollIntoView();
}

const WEEKDAYS = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const lists = computed(() => {
  if (!d.value) return {};
  return {
    products: d.value.products.map((p) => ({ key: p.id, label: withBrand(p), detail: qty(p.quantity, p.unit), value: p.revenue })),
    brands: d.value.brands.map((b) => ({ key: b.name, label: b.name, detail: `${b.products} produtos`, value: b.revenue })),
    sellers: d.value.sellers.map((s) => ({
      key: s.name ?? '', label: s.name ?? 'Sem vendedor', detail: salesCount(s.sales), value: s.revenue, pickable: !!s.name,
    })),
    weekdays: d.value.weekdays.map((w) => ({ key: w.day, label: WEEKDAYS[w.day], detail: salesCount(w.sales), value: w.revenue })),
    hours: d.value.hours.map((h) => ({ key: h.hour, label: `${String(h.hour).padStart(2, '0')}h`, detail: salesCount(h.sales), value: h.revenue })),
    payments: d.value.payments.map((m) => ({ key: m.name, label: m.name, detail: salesCount(m.sales), value: m.revenue })),
    up: d.value.movers.up.map((m) => ({ key: m.id, label: withBrand(m), detail: `${money(m.before)} → ${money(m.now)}`, value: m.now - m.before })),
    down: d.value.movers.down.map((m) => ({ key: m.id, label: withBrand(m), detail: `${money(m.before)} → ${money(m.now)}`, value: m.before - m.now })),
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

const plus = (v) => `+${money(v)}`;
const minus = (v) => `−${money(v)}`;
const best = computed(() => {
  const days = d.value?.weekdays ?? [];
  return days.length ? days.reduce((a, b) => (b.revenue > a.revenue ? b : a)) : null;
});
// ---------- Abas novas ----------
const month = computed(() => d.value?.filters.to.slice(0, 7) ?? '');
const monthName = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

// Vendedores contra o período anterior de mesmo tamanho.
const sellerRows = computed(() => {
  if (!d.value) return [];
  const before = new Map(d.value.previous.sellers.map((s) => [s.name, s]));
  return d.value.sellers.map((s) => {
    const p = before.get(s.name);
    return { ...s, before: p?.revenue ?? 0, beforeSales: p?.sales ?? 0, delta: change(s.revenue, p?.revenue), deltaSales: change(s.sales, p?.sales) };
  });
});

const paymentRows = computed(() => {
  const list = d.value?.payments ?? [];
  const total = list.reduce((sum, m) => sum + Number(m.revenue), 0);
  return list.map((m) => ({ ...m, share: total ? m.revenue / total : 0, ticket: m.sales ? m.revenue / m.sales : 0 }));
});

// Concentração: quanto do faturamento vem dos 3 e dos 10 maiores clientes.
const concentration = computed(() => {
  if (!d.value?.totals.revenue) return null;
  const sum = (n) => d.value.customers.slice(0, n).reduce((s, c) => s + Number(c.revenue), 0) / d.value.totals.revenue;
  return { top3: sum(3), top10: sum(10) };
});

// Plano de ação do mês escolhido: texto livre, o admin escreve, todos com o painel leem.
const planMonth = ref(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7));
const plan = useLoader(() => (tab.value === 'plano' ? api.get(`/analytics/plan?month=${planMonth.value}`) : null), { watchSource: () => [planMonth.value, tab.value] });
const planText = ref('');
watch(() => plan.data.value, (p) => (planText.value = p?.body ?? ''));
const planStatus = ref(null);
async function savePlan() {
  planStatus.value = null;
  try {
    plan.data.value = await api.put('/analytics/plan', { month: planMonth.value, body: planText.value });
    planStatus.value = { ok: 'Plano salvo.' };
  } catch (e) {
    planStatus.value = { error: e.message };
  }
}
const dateTimeBr = (ts) => new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
</script>

<template>
  <div class="page-header">
    <h1>Desempenho</h1>
  </div>

  <form class="period" @submit.prevent>
    <div class="segmented" role="group" aria-label="Período">
      <button
        v-for="p in presets"
        :key="p.label"
        type="button"
        :aria-pressed="isPreset(p)"
        @click="setFilters({ from: p.from, to: p.to })"
      >{{ p.label }}</button>
    </div>
    <div class="dates">
      <div class="field"><label for="bi-from">De</label><input id="bi-from" type="date" :value="d?.filters.from" @change="setFilters({ from: $event.target.value })" /></div>
      <div class="field"><label for="bi-to">Até</label><input id="bi-to" type="date" :value="d?.filters.to" @change="setFilters({ to: $event.target.value })" /></div>
      <BranchFilter v-if="isAdmin" :model-value="query.branch_id ?? ''" @update:model-value="(v) => setFilters({ branch_id: v })" />
      <div class="field">
        <label for="bi-source">Origem</label>
        <select id="bi-source" :value="query.source ?? ''" @change="setFilters({ source: $event.target.value })">
          <option value="">Todas</option><option value="sic">Sistema antigo</option><option value="rv">RVendas</option>
        </select>
      </div>
    </div>
  </form>
  <div v-if="chips.length" class="chips">
    <span class="muted">Filtrando por</span>
    <button v-for="c in chips" :key="c.key" type="button" class="chip" :aria-label="`Tirar filtro ${c.label}`" @click="setFilters({ [c.key]: null })">
      {{ c.label }} <span aria-hidden="true">×</span>
    </button>
    <button type="button" class="link" @click="setFilters({ seller: null, brand: null, product_id: null, customer_id: null })">Limpar filtros</button>
  </div>

  <div class="tab-strip wide-tabs" role="group" aria-label="Abas do painel">
    <button v-for="[k, label] in TABS" :key="k" type="button" :aria-pressed="tab === k" @click="setTab(k)">{{ label }}</button>
  </div>
  <!-- No celular, oito abas viram seis linhas: uma lista de escolha ocupa uma. -->
  <div class="field narrow-tabs">
    <label for="bi-tab">Aba</label>
    <select id="bi-tab" :value="tab" @change="setTab($event.target.value)">
      <option v-for="[k, label] in TABS" :key="k" :value="k">{{ label }}</option>
    </select>
  </div>

  <LoadState :loading="board.loading.value && !d" :error="board.error.value" @retry="board.reload">
    <div v-if="d" class="board" :class="{ stale: board.loading.value }" :aria-busy="board.loading.value">
      <template v-if="tab === 'geral'">
      <!-- Como estamos: a placa da loja, o único bloco escuro da tela. -->
      <section class="plate" aria-labelledby="revenue-title">
        <div class="plate-top">
          <div class="headline">
            <h2 id="revenue-title" class="range">Faturamento de {{ dateBr(d.filters.from) }} a {{ dateBr(d.filters.to) }}</h2>
            <p class="revenue num">{{ money(d.totals.revenue) }}</p>
            <p v-if="revenueDelta" class="compare">
              <strong class="delta" :class="{ up: revenueDelta.up, down: revenueDelta.down }" :aria-label="revenueDelta.label">{{ revenueDelta.text }}</strong>
              sobre {{ money(d.previous.revenue) }} de {{ dateBr(d.previous.from) }} a {{ dateBr(d.previous.to) }}
            </p>
            <p v-else class="compare">Sem vendas no período anterior para comparar.</p>
          </div>
          <dl class="facts">
            <div v-for="f in facts" :key="f.label">
              <dt>{{ f.label }}</dt>
              <dd class="num">
                {{ f.value }}
                <small v-if="f.delta" class="delta" :class="{ up: f.delta.up, down: f.delta.down }" :aria-label="f.delta.label">{{ f.delta.text }}</small>
              </dd>
              <dd v-if="f.note" class="note">{{ f.note }}</dd>
            </div>
          </dl>
        </div>
        <TrendChart :points="d.series" :granularity="d.granularity" label="Faturamento no período" />
      </section>

      <section v-if="attention.length" class="attention" aria-labelledby="attention-title">
        <h2 id="attention-title">Pede atenção</h2>
        <ul>
          <li v-for="a in attention" :key="a.key">
            <span>{{ a.text }}</span>
            <a :href="a.href" @click.prevent="act(a)">{{ a.action }}</a>
          </li>
        </ul>
      </section>

      <p v-if="best" class="insight">{{ WEEKDAYS[best.day] }} é o dia que mais vende no período.</p>
      </template>

      <template v-else-if="tab === 'vendas'">
        <section class="block">
          <h3>Mês a mês</h3>
          <div class="table-scroll">
            <table v-stack="'Mês'">
              <thead><tr><th>Mês</th><th class="right">Faturamento</th><th class="right">Vendas</th><th class="right">Ticket médio</th><th class="right">Dias com venda</th><th class="right">Clientes</th></tr></thead>
              <tbody>
                <tr v-for="m in d.months" :key="m.month">
                  <td>{{ monthName(m.month) }}</td>
                  <td class="right num">{{ money(m.revenue) }}</td>
                  <td class="right num">{{ int.format(m.sales) }}</td>
                  <td class="right num">{{ money(m.sales ? m.revenue / m.sales : 0) }}</td>
                  <td class="right num">{{ m.days }}</td>
                  <td class="right num">{{ int.format(m.customers) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="!d.months.length" class="muted">Nenhuma venda no período.</p>
        </section>
        <div class="grid">
          <section class="block">
            <h3>Dia da semana</h3>
            <BarList :items="lists.weekdays" :format="money" />
          </section>
          <section class="block">
            <h3>Hora do dia</h3>
            <BarList :items="lists.hours" :format="money" />
          </section>
        </div>
        <section class="block">
          <h3>Dia da semana e hora</h3>
          <p class="muted hint">Faturamento de cada hora em cada dia da semana; quanto mais escuro, mais vende.</p>
          <HeatMatrix :cells="d.matrix" />
        </section>
      </template>

      <template v-else-if="tab === 'produtos'">
        <section class="block" aria-labelledby="abc-title">
          <h3 id="abc-title">Curva ABC</h3>
          <AbcCurve :query="query" />
        </section>
        <div class="grid">
          <section class="block">
            <h3>Produtos que mais faturam</h3>
            <BarList :items="lists.products" :format="money" :selected="query.product_id" pickable @pick="(i) => toggle('product_id', i.key)" />
          </section>
          <section class="block">
            <h3>Marcas</h3>
            <BarList :items="lists.brands" :format="money" :selected="query.brand" pickable empty="Nenhuma venda de produto com marca." @pick="(i) => toggle('brand', i.key)" />
          </section>
          <section class="block">
            <h3>Em alta</h3>
            <p class="muted hint">Quanto mais faturaram que no período anterior.</p>
            <BarList :items="lists.up" :format="plus" :selected="query.product_id" pickable empty="Nenhum produto cresceu." @pick="(i) => toggle('product_id', i.key)" />
          </section>
          <section class="block">
            <h3>Em queda</h3>
            <p class="muted hint">Quanto menos faturaram que no período anterior.</p>
            <BarList :items="lists.down" :format="minus" :selected="query.product_id" pickable empty="Nenhum produto caiu." @pick="(i) => toggle('product_id', i.key)" />
          </section>
        </div>
      </template>

      <template v-else-if="tab === 'clientes'">
        <section class="block">
          <h3>Situação dos clientes</h3>
          <p class="muted hint">Quem comprou nos 12 meses até {{ dateBr(d.filters.to) }}, pela última compra.</p>
          <dl class="status">
            <div><dt>Ativos</dt><dd class="num">{{ int.format(d.customer_status.active) }}</dd><dd class="note">compraram nos últimos 30 dias</dd></div>
            <div><dt>Atenção</dt><dd class="num">{{ int.format(d.customer_status.attention) }}</dd><dd class="note">última compra entre 31 e 90 dias</dd></div>
            <div><dt>Sem compra recente</dt><dd class="num">{{ int.format(d.customer_status.inactive) }}</dd><dd class="note">mais de 90 dias sem comprar</dd></div>
            <div v-if="concentration"><dt>Concentração</dt><dd class="num">{{ pct.format(concentration.top10) }}</dd><dd class="note">do faturamento vem dos 10 maiores clientes ({{ pct.format(concentration.top3) }} dos 3 maiores)</dd></div>
          </dl>
        </section>
        <div class="grid">
          <section class="block">
            <h3>Clientes que mais compram</h3>
            <BarList :items="lists.customers" :format="money" :selected="query.customer_id" pickable empty="Nenhuma venda com cliente identificado." @pick="(i) => toggle('customer_id', i.key)" />
          </section>
          <section class="block">
            <h3>Clientes para reativar</h3>
            <p class="muted hint">Compraram 3 vezes ou mais e estão há mais de 3 meses sem comprar.</p>
            <p v-if="!d.dormant.length" class="muted">Ninguém sumido com esses filtros.</p>
            <ul v-else class="dormant">
              <li v-for="c in d.dormant" :key="c.id">
                <RouterLink :to="{ name: 'customer', params: { id: c.id } }">{{ c.name }}</RouterLink>
                <small class="muted">{{ c.sales }} compras, a última em {{ dateBr(c.last_sale) }}<template v-if="c.revenue">; {{ money(c.revenue) }} no último ano</template></small>
              </li>
            </ul>
          </section>
        </div>
      </template>

      <template v-else-if="tab === 'estoque'">
        <section id="estoque" class="block">
          <h3>Estoque: o que fazer</h3>
          <StockActions v-model:list="stockList" v-model:idle-days="idleDays" :state="stock" :query="stockQuery" />
        </section>
        <section class="block">
          <h3>Quanto comprar</h3>
          <PurchaseBlock :query="query" />
        </section>
        <section id="contagem" class="block">
          <h3>Última contagem</h3>
          <CountDivergence :state="count" />
        </section>
      </template>

      <template v-else-if="tab === 'vendedores'">
        <section class="block">
          <h3>Vendedores no período</h3>
          <BarList :items="lists.sellers" :format="money" :selected="query.seller" pickable @pick="(i) => toggle('seller', i.key)" />
        </section>
        <section class="block">
          <h3>Contra o período anterior</h3>
          <p class="muted hint">De {{ dateBr(d.previous.from) }} a {{ dateBr(d.previous.to) }}, mesmo tamanho do período escolhido.</p>
          <div class="table-scroll">
            <table v-stack="'Vendedor'">
              <thead><tr><th>Vendedor</th><th class="right">Faturamento</th><th class="right">Anterior</th><th class="right">Variação</th><th class="right">Vendas</th><th class="right">Anteriores</th><th class="right">Variação</th></tr></thead>
              <tbody>
                <tr v-for="r in sellerRows" :key="r.name ?? ''">
                  <td>{{ r.name ?? 'Sem vendedor' }}</td>
                  <td class="right num">{{ money(r.revenue) }}</td>
                  <td class="right num">{{ money(r.before) }}</td>
                  <td class="right num"><span v-if="r.delta" class="delta" :class="{ up: r.delta.up, down: r.delta.down }" :aria-label="r.delta.label">{{ r.delta.text }}</span><span v-else class="muted">sem base</span></td>
                  <td class="right num">{{ int.format(r.sales) }}</td>
                  <td class="right num">{{ int.format(r.beforeSales) }}</td>
                  <td class="right num"><span v-if="r.deltaSales" class="delta" :class="{ up: r.deltaSales.up, down: r.deltaSales.down }" :aria-label="r.deltaSales.label">{{ r.deltaSales.text }}</span><span v-else class="muted">sem base</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section class="block">
          <h3>Metas de {{ monthName(month) }}</h3>
          <p class="muted hint">O mês é o do fim do período escolhido.</p>
          <GoalsBlock :month="month" :branch-id="query.branch_id ?? ''" />
        </section>
      </template>

      <template v-else-if="tab === 'pagamentos'">
        <p class="muted hint">Só as vendas feitas no RVendas: o sistema antigo não guardava o pagamento.</p>
        <p v-if="!paymentRows.length" class="muted">Nenhuma venda do RVendas no período.</p>
        <template v-else>
          <section class="block">
            <h3>Faturamento por forma</h3>
            <BarList :items="lists.payments" :format="money" />
          </section>
          <section class="block">
            <h3>Participação</h3>
            <div class="table-scroll">
              <table v-stack="'Forma'">
                <thead><tr><th>Forma</th><th class="right">Valor</th><th class="right">Vendas</th><th class="right">Ticket médio</th><th class="right">Participação</th></tr></thead>
                <tbody>
                  <tr v-for="m in paymentRows" :key="m.name">
                    <td>{{ m.name }}</td><td class="right num">{{ money(m.revenue) }}</td><td class="right num">{{ int.format(m.sales) }}</td>
                    <td class="right num">{{ money(m.ticket) }}</td><td class="right num">{{ pct.format(m.share) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
      </template>

      <template v-else-if="tab === 'plano'">
        <div class="field plan-month">
          <label for="plan-month">Mês</label>
          <input id="plan-month" v-model="planMonth" type="month" />
        </div>
        <section class="block">
          <h3>Como bater a meta</h3>
          <GoalsBlock :month="planMonth" :branch-id="query.branch_id ?? ''" actions />
        </section>
        <section class="block">
          <h3>Plano de ação de {{ monthName(planMonth) }}</h3>
          <LoadState :loading="plan.loading.value && !plan.data.value" :error="plan.error.value" @retry="plan.reload">
            <form v-if="isAdmin" @submit.prevent="savePlan">
              <label for="plan-body" class="visually-hidden">Plano de ação</label>
              <textarea id="plan-body" v-model="planText" rows="10" placeholder="O que a equipe vai fazer neste mês: quem liga para quais clientes, que produtos empurrar, que promoção fazer."></textarea>
              <div class="plan-footer">
                <small v-if="plan.data.value?.updated_at" class="muted">Salvo por {{ plan.data.value.updated_by }} em {{ dateTimeBr(plan.data.value.updated_at) }}</small>
                <small v-if="planStatus?.ok" class="saved" role="status">{{ planStatus.ok }}</small>
                <small v-if="planStatus?.error" class="negative-value" role="alert">{{ planStatus.error }}</small>
                <button type="submit">Salvar plano</button>
              </div>
            </form>
            <template v-else>
              <p v-if="plan.data.value?.body" class="plan-text">{{ plan.data.value.body }}</p>
              <p v-else class="muted">Nenhum plano escrito para este mês.</p>
            </template>
          </LoadState>
        </section>
      </template>

      <section v-if="showSales" class="related">
        <h2>Vendas {{ d.filters.product_name ? `de ${d.filters.product_name}` : '' }}{{ d.filters.customer_name ? ` para ${d.filters.customer_name}` : '' }}</h2>
        <LoadState
          :loading="sales.loading.value && !sales.data.value"
          :error="sales.error.value"
          :empty="sales.data.value?.total === 0"
          empty-message="Nenhuma venda com esses filtros."
          @retry="sales.reload"
        >
          <div class="table-scroll">
            <table>
              <thead><tr><th>Data</th><th>Venda</th><th>Itens</th><th class="wide-only">Cliente</th><th class="wide-only">Vendedor</th><th class="right">Valor</th></tr></thead>
              <tbody>
                <tr v-for="s in sales.data.value?.items" :key="s.sale_key">
                  <td>{{ dateBr(s.sold_on) }}</td>
                  <td>
                    <RouterLink v-if="s.order_id" :to="{ name: 'order', params: { id: s.order_id } }">nº {{ s.number }}</RouterLink>
                    <span v-else class="muted">sistema antigo</span>
                  </td>
                  <td>{{ s.products }}</td>
                  <td class="wide-only">
                    <RouterLink v-if="s.customer_id" :to="{ name: 'customer', params: { id: s.customer_id } }">{{ s.customer }}</RouterLink>
                    <span v-else class="muted">Consumidor final</span>
                  </td>
                  <td class="wide-only">{{ s.seller ?? 'Sem vendedor' }}</td>
                  <td class="right">{{ money(s.revenue) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <Pagination :page="sales.data.value?.page" :per-page="sales.data.value?.per_page" :total="sales.data.value?.total" @go="(p) => (salesPage = p)" />
        </LoadState>
      </section>
      <p v-else class="muted hint">Clique num produto, marca, vendedor ou cliente para filtrar o painel por ele.</p>
      <p class="muted source">Vendas: histórico do sistema antigo mais as vendas finalizadas no RVendas. Estoque e contagem: os de hoje.</p>
    </div>
  </LoadState>
</template>

<style scoped>
.period {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--space-2) var(--space-3);
  margin-bottom: var(--space-3);
}
.dates {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.narrow-tabs {
  display: none;
}
@media (max-width: 699px) {
  .wide-tabs {
    display: none;
  }
  .narrow-tabs {
    display: block;
  }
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

/* ---------- A placa: o faturamento é o número que o dono procura primeiro ---------- */
.plate {
  background: var(--plate);
  color: var(--on-plate);
  border-radius: var(--radius);
  padding: var(--space-4);
  margin-bottom: var(--space-3);
  /* O gráfico no fundo escuro: traço claro, grade quase apagada. */
  --chart-line: var(--on-plate);
  --chart-grid: rgb(237 242 244 / 0.14);
  --chart-text: var(--on-plate-muted);
  --chart-ring: var(--plate);
  --chart-link: var(--on-plate);
}
.plate-top {
  margin-bottom: var(--space-4);
}
.headline {
  margin-bottom: var(--space-4);
}
.range {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
  color: var(--on-plate-muted);
}
.revenue {
  margin: var(--space-1) 0;
  font-size: clamp(1.9rem, 7vw, 4rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.05;
}
.compare {
  margin: 0;
  color: var(--on-plate-muted);
}
.delta {
  font-weight: 700;
  white-space: nowrap;
}
.plate .up {
  color: var(--on-plate-up);
}
.plate .down {
  color: var(--on-plate-down);
}
.facts {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-3);
  margin: 0;
  align-content: start;
}
.facts div {
  padding-left: var(--space-3);
  border-left: 1px solid rgb(245 245 247 / 0.2);
}
.facts div:first-child {
  padding-left: 0;
  border-left: none;
}
.facts dt {
  color: var(--on-plate-muted);
  font-size: 0.9rem;
}
.facts dd {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 600;
  overflow-wrap: normal; /* número não quebra no meio ("R$ 318,6 / 5"); a variação desce inteira */
}
.facts dd small {
  font-size: 0.85rem;
}
.facts .note {
  font-size: 0.8rem;
  font-weight: 400;
  color: var(--on-plate-muted);
  margin-top: 2px;
}
/* O balão e a tabela do gráfico são claros: texto escuro, mesmo dentro da placa. */
.plate :deep(.as-table table),
.plate :deep(.tip) {
  color: var(--text);
}

/* ---------- O que pede atenção ---------- */
.attention {
  background: var(--yellow-light);
  border: 1px solid var(--yellow-border);
  border-radius: var(--radius);
  padding: var(--space-3);
  margin-bottom: var(--space-4);
}
.attention h2 {
  font-size: 1.1rem;
  margin-bottom: var(--space-2);
}
.attention ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 0 var(--space-4);
}
.attention li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--space-3);
  font-weight: 600;
}
.attention a {
  min-height: var(--target);
  display: inline-flex;
  align-items: center;
  font-weight: 400;
}

.section-title {
  margin: var(--space-5) 0 var(--space-3);
  font-size: 1.5rem;
  scroll-margin-top: calc(var(--toolbar-height) + var(--space-3));
}
.insight {
  margin: calc(-1 * var(--space-2)) 0 var(--space-3);
}
.block h3 {
  font-size: 1.1rem;
  margin-bottom: var(--space-2);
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
.related {
  margin-top: var(--space-4);
}
.related h2 {
  font-size: 1.1rem;
}
.source {
  margin-top: var(--space-4);
  font-size: 0.9rem;
}

.status {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: var(--space-3);
  margin: 0;
}
.status dt {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.status dd {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
}
.status .note {
  font-size: 0.85rem;
  font-weight: 400;
  color: var(--text-muted);
}
/* Variação fora da placa: verde e vermelho do fundo claro; a seta e o sinal dizem o mesmo. */
.block .up {
  color: var(--ok);
}
.block .down {
  color: var(--error);
}
.plan-month {
  max-width: 14rem;
}
.block textarea {
  width: 100%;
}
.plan-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-2);
}
.saved {
  color: var(--ok);
}
.plan-text {
  white-space: pre-line;
  margin: 0;
}

@media (max-width: 1499px) {
  .facts {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .facts div:nth-child(3n + 1) {
    padding-left: 0;
    border-left: none;
  }
}
@media (max-width: 699px) {
  .plate {
    padding: var(--space-3);
  }
  .facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .facts div:nth-child(n) {
    padding-left: var(--space-3);
    border-left: 1px solid rgb(245 245 247 / 0.2);
  }
  .facts div:nth-child(2n + 1) {
    padding-left: 0;
    border-left: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .board.stale {
    transition: none;
  }
}
</style>
