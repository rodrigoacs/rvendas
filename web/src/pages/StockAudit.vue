<script setup>
// Auditoria de estoque (só admin): toda mudança de estoque, de onde veio (venda, inventário, entrada,
// ajuste, importação), quem lançou e o saldo do produto logo depois.
import { computed, reactive, ref, watch } from 'vue';
import { api } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import AppSelect from '../components/AppSelect.vue';
import FilterBar from '../components/FilterBar.vue';
import LoadState from '../components/LoadState.vue';
import { MOVEMENT_TYPES, shortDateTime, quantity as qty } from '../composables/format.js';
import { PERIODS, usePeriods } from '../composables/periods.js';
import { useLoader } from '../composables/useLoader.js';

const filters = reactive({ q: '', type: '', user_id: '', from: '', to: '' });
const { period, pick: pickPeriod, name: periodName } = usePeriods(filters);
Object.assign(filters, { from: PERIODS[2].from(), to: PERIODS[2].to() });
const users = useLoader(() => api.get('/users?per_page=200'));
const TYPES = [{ value: '', label: 'Todos' }, ...Object.entries(MOVEMENT_TYPES).map(([value, label]) => ({ value, label }))];
const userOptions = computed(() => [{ value: '', label: 'Todos' }, ...(users.data.value?.items ?? []).map((u) => ({ value: u.id, label: u.name }))]);

const PER_PAGE = 50;
const page = ref(1);
const items = ref([]);
const list = useLoader(
  async () => {
    const r = await api.get(`/stock/movements?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value, per_page: PER_PAGE })}`);
    items.value = page.value === 1 ? r.items : [...items.value, ...r.items];
    return r;
  },
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
watch(() => ({ ...filters }), () => (page.value = 1), { deep: true });
</script>

<template>
  <h1>Auditoria de estoque</h1>
  <p class="muted intro">Toda mudança de estoque fica aqui: venda, contagem fechada, entrada, saída, ajuste e importação. Nada se apaga; correção entra como ajuste.</p>

  <FilterBar role="search" collapsed>
    <template #main>
      <div class="field search">
        <label for="a-q" class="visually-hidden">Buscar produto</label>
        <UInput id="a-q" icon="i-lucide-search" v-model="filters.q" type="search" placeholder="Produto ou SKU" />
      </div>
      <div class="segmented periods" role="group" aria-label="Período">
        <UButton v-for="p in PERIODS" :key="p.label" variant="segment" :aria-pressed="period === p" @click="pickPeriod(p)">{{ p.label }}</UButton>
      </div>
    </template>
    <div class="field">
      <label for="a-type">Tipo</label>
      <AppSelect id="a-type" v-model="filters.type" :items="TYPES" />
    </div>
    <div class="field">
      <label for="a-user">Quem lançou</label>
      <AppSelect id="a-user" v-model="filters.user_id" :items="userOptions" />
    </div>
    <div class="field"><label for="a-from">De</label><UInput id="a-from" v-model="filters.from" type="date" :data-uncounted="period ? '' : undefined" /></div>
    <div class="field"><label for="a-to">Até</label><UInput id="a-to" v-model="filters.to" type="date" :data-uncounted="period ? '' : undefined" /></div>
  </FilterBar>

  <LoadState
    :loading="list.loading.value && page === 1"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="`Nenhuma mudança de estoque com esses filtros em ${periodName.toLowerCase()}.`"
    @retry="list.reload"
  >
    <div class="list-card">
      <div class="table-scroll">
        <table v-stack="'Produto'">
          <thead>
            <tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="right">Qtd.</th><th class="right">Saldo depois</th><th>Origem e motivo</th><th>Quem</th></tr>
          </thead>
          <tbody>
            <tr v-for="m in items" :key="m.id">
              <td class="nowrap">{{ shortDateTime(m.created_at) }}</td>
              <td>
                <RouterLink :to="{ name: 'product', params: { id: m.product_id } }">{{ m.product }}</RouterLink>
                <br /><small class="muted">{{ m.sku }}</small>
              </td>
              <td>{{ MOVEMENT_TYPES[m.type] }}<AppBadge v-if="m.forced" status="negative">sem estoque</AppBadge></td>
              <td class="right num" :class="{ 'negative-value': m.quantity < 0 }">{{ m.quantity > 0 ? '+' : '' }}{{ qty(m.quantity) }}</td>
              <td class="right num" :class="{ 'negative-value': m.balance < 0 }">{{ qty(m.balance, m.unit) }}</td>
              <td>
                <RouterLink v-if="m.order_id" :to="{ name: 'order', params: { id: m.order_id } }">Venda {{ m.order_number }}</RouterLink>
                <RouterLink v-else-if="m.inventory_id" :to="{ name: 'inventory', params: { id: m.inventory_id } }">Inventário {{ m.inventory_id }}</RouterLink>
                <template v-if="m.reason"><template v-if="m.order_id || m.inventory_id">: </template>{{ m.reason }}</template>
              </td>
              <td class="cell-name" :title="m.user">{{ m.user }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p v-if="items.length < (list.data.value?.total ?? 0)" class="load-more">
      <UButton :disabled="list.loading.value" @click="page++">
        {{ list.loading.value ? 'Carregando...' : `Carregar mais (${list.data.value.total - items.length})` }}
      </UButton>
    </p>
  </LoadState>
</template>

<style scoped>
.intro {
  max-width: 60ch;
}
.nowrap {
  white-space: nowrap;
}
</style>
