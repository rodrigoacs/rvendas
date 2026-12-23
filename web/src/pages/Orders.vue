<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import AppSelect from '../components/AppSelect.vue';
import BranchFilter from '../components/BranchFilter.vue';
import DetailDialog from '../components/DetailDialog.vue';
import FilterBar from '../components/FilterBar.vue';
import LegacySales from '../components/LegacySales.vue';
import OrderDetail from '../components/OrderDetail.vue';
import LoadState from '../components/LoadState.vue';
import { money, shortDateTime } from '../composables/format.js';
import { PERIODS, usePeriods } from '../composables/periods.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const route = useRoute();
// Aba na URL (?tab=legacy), para o voltar do navegador e o link funcionarem.
const legacy = computed(() => route.query.tab === 'legacy');
const tabs = [['RVendas', undefined], ['Sistema antigo', 'legacy']];
const { isAdmin } = useSession();
const filters = reactive({ q: '', status: '', from: '', to: '', branch_id: '', payment: '' });
const methods = useLoader(() => api.get('/payment-methods'));
const STATUSES = [
  { value: '', label: 'Todas' }, { value: 'open', label: 'Em aberto' },
  { value: 'completed', label: 'Finalizadas' }, { value: 'canceled', label: 'Canceladas' },
];
const methodOptions = computed(() => [{ value: '', label: 'Todos' }, ...(methods.data.value ?? []).map((m) => ({ value: m.code, label: m.name }))]);

const { period, pick: pickPeriod, name: periodName } = usePeriods(filters);
Object.assign(filters, { from: PERIODS[0].from(), to: PERIODS[0].to() });

// O fechamento abre no dia filtrado (se for um dia só) ou em hoje, na loja filtrada.
const closing = computed(() => ({
  name: 'cash-closing',
  query: Object.fromEntries(Object.entries({
    date: filters.from && filters.from === filters.to ? filters.from : '', branch_id: filters.branch_id,
  }).filter(([, v]) => v)),
}));

// "Carregar mais" junta a próxima página à lista; mudar um filtro volta para a primeira.
const PER_PAGE = 50;
const page = ref(1);
const items = ref([]);
const list = useLoader(
  async () => {
    const r = await api.get(`/orders?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value, per_page: PER_PAGE })}`);
    items.value = page.value === 1 ? r.items : [...items.value, ...r.items];
    return r;
  },
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
watch(() => ({ ...filters }), () => (page.value = 1), { deep: true });
// Ao fechar a ficha (que pode ter cancelado a venda), a lista volta do começo, sem repetir linhas.
const refresh = () => (page.value === 1 ? list.reload() : (page.value = 1));

// Vendedor e Loja só aparecem quando a lista tem mais de um.
const several = (key) => new Set(items.value.map((o) => o[key])).size > 1;
const STATUS_TAG = { open: 'Em aberto', completed: 'Finalizada', canceled: 'Cancelada' };
</script>

<template>
  <div class="page-header">
    <h1>Vendas</h1>
    <div class="actions">
      <RouterLink :to="closing" class="head-link" target="_blank">Fechamento de caixa</RouterLink>
      <UButton :to="{ name: 'sale' }" color="primary" variant="solid">Nova venda</UButton>
    </div>
  </div>
  <div class="tab-strip" role="group" aria-label="Origem das vendas">
    <UButton v-for="[label, tab] in tabs" :key="label" variant="tab" :aria-pressed="route.query.tab === tab" @click="router.replace({ query: { tab } })">{{ label }}</UButton>
  </div>
  <LegacySales v-if="legacy" />
  <template v-else>
  <FilterBar role="search" collapsed>
    <template #main>
      <div class="field search">
        <label for="f-q" class="visually-hidden">Buscar venda</label>
        <UInput id="f-q" icon="i-lucide-search" v-model="filters.q" type="search" placeholder="Nº, cliente, CPF/CNPJ ou valor" />
      </div>
      <div class="segmented periods" role="group" aria-label="Período">
        <UButton v-for="p in PERIODS" :key="p.label" variant="segment" :aria-pressed="period === p" @click="pickPeriod(p)">{{ p.label }}</UButton>
      </div>
    </template>
    <div class="field">
      <label for="f-status">Situação</label>
      <AppSelect id="f-status" v-model="filters.status" :items="STATUSES" />
    </div>
    <div class="field"><label for="f-from">De</label><UInput id="f-from" v-model="filters.from" type="date" :data-uncounted="period ? '' : undefined" /></div>
    <div class="field"><label for="f-to">Até</label><UInput id="f-to" v-model="filters.to" type="date" :data-uncounted="period ? '' : undefined" /></div>
    <div class="field">
      <label for="f-payment">Pagamento</label>
      <AppSelect id="f-payment" v-model="filters.payment" :items="methodOptions" />
    </div>
    <BranchFilter v-if="isAdmin" v-model="filters.branch_id" />
  </FilterBar>
  <LoadState
    :loading="list.loading.value && page === 1"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="filters.q ? `Nenhuma venda com “${filters.q}” em ${periodName.toLowerCase()}.` : 'Nenhuma venda com esses filtros.'"
    @retry="list.reload"
  >
    <div class="list-card">
      <div class="table-scroll">
        <table v-stack="'Cliente'" class="orders">
          <thead>
            <tr>
              <th>Nº</th><th>Data</th><th>Cliente</th><th v-if="several('seller')" class="wide-only">Vendedor</th>
              <th v-if="isAdmin && several('branch')" class="wide-only">Loja</th><th class="wide-only">Pagamento</th><th>Situação</th><th class="right">Total</th>
            </tr>
          </thead>
          <tbody>
            <!-- A linha inteira abre a venda; o número é o link para quem usa o teclado. -->
            <tr v-for="o in items" :key="o.id" class="clickable" :class="o.status" @click="router.push({ name: 'order', params: { id: o.id } })">
              <td><RouterLink :to="{ name: 'order', params: { id: o.id } }" class="number num" @click.stop>{{ o.number }}</RouterLink></td>
              <td class="nowrap">{{ shortDateTime(o.completed_at ?? o.created_at) }}</td>
              <td>{{ o.customer ?? 'Consumidor final' }}</td>
              <td v-if="several('seller')" class="wide-only">{{ o.seller }}</td>
              <td v-if="isAdmin && several('branch')" class="wide-only">{{ o.branch }}</td>
              <td class="wide-only">{{ o.payments }}</td>
              <td><AppBadge v-if="STATUS_TAG[o.status]" :status="o.status">{{ STATUS_TAG[o.status] }}</AppBadge></td>
              <td class="right num total">{{ money(o.total) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <!-- Soma só as finalizadas do período filtrado. -->
      <p class="list-footer num">
        <span>{{ periodName }} · {{ list.data.value?.summary.completed }} {{ list.data.value?.summary.completed === 1 ? 'venda finalizada' : 'vendas finalizadas' }}</span>
        <strong>{{ money(list.data.value?.summary.amount) }}</strong>
      </p>
    </div>
    <p v-if="items.length < (list.data.value?.total ?? 0)" class="load-more">
      <UButton :disabled="list.loading.value" @click="page++">
        {{ list.loading.value ? 'Carregando...' : `Carregar mais (${list.data.value.total - items.length})` }}
      </UButton>
    </p>
  </LoadState>
  </template>
  <DetailDialog title="Venda" :component="OrderDetail" @closed="refresh" />
</template>

<style scoped>
.head-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--target);
  margin-right: var(--space-2);
}
.nowrap {
  white-space: nowrap;
}
.number {
  color: var(--text-muted);
}
/* Finalizada é o normal e fica sem selo; cancelada fica riscada e apagada, mas legível. */
tr.canceled td {
  color: var(--text-muted);
  text-decoration: line-through;
}
tr.canceled .badge {
  text-decoration: none;
}
.list-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3);
  border-top: 0.5px solid var(--border-light);
  background: var(--table-header);
}
</style>
