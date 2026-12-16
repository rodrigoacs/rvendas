<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import BranchFilter from '../components/BranchFilter.vue';
import DetailDialog from '../components/DetailDialog.vue';
import FilterBar from '../components/FilterBar.vue';
import LegacySales from '../components/LegacySales.vue';
import OrderDetail from '../components/OrderDetail.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { ORDER_STATUS, dateTime, money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const route = useRoute();
// Aba na URL (?tab=legacy), para o voltar do navegador e o link funcionarem.
const legacy = computed(() => route.query.tab === 'legacy');
const tabs = [['RVendas', undefined], ['Sistema antigo', 'legacy']];
const { isAdmin } = useSession();
const filters = reactive({ number: '', status: '', from: '', to: '', branch_id: '', payment: '' });
const methods = useLoader(() => api.get('/payment-methods'));

// Atalhos de dia no horário da loja: "hoje" e "ontem" preenchem o De e o Até.
const localDay = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const days = [['Hoje', 0], ['Ontem', -1]].map(([label, offset]) => ({ label, offset }));
const isDay = (offset) => filters.from === localDay(offset) && filters.to === localDay(offset);
function pickDay(offset) {
  const day = isDay(offset) ? '' : localDay(offset); // clicar de novo tira o filtro
  Object.assign(filters, { from: day, to: day });
  page.value = 1;
}
// O fechamento abre no dia filtrado (se for um dia só) ou em hoje, na loja filtrada.
const closing = computed(() => ({
  name: 'cash-closing',
  query: Object.fromEntries(Object.entries({
    date: filters.from && filters.from === filters.to ? filters.from : '', branch_id: filters.branch_id,
  }).filter(([, v]) => v)),
}));
const page = ref(1);
const list = useLoader(
  () => api.get(`/orders?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value })}`),
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
</script>

<template>
  <div class="page-header">
    <h1>Vendas</h1>
    <div class="actions">
      <RouterLink :to="closing" class="button" target="_blank">Fechamento de caixa</RouterLink>
      <RouterLink :to="{ name: 'sale' }" class="button primary">Nova venda</RouterLink>
    </div>
  </div>
  <div class="tabs" role="group" aria-label="Origem das vendas">
    <button v-for="[label, tab] in tabs" :key="label" type="button" :aria-pressed="route.query.tab === tab" @click="router.replace({ query: { tab } })">{{ label }}</button>
  </div>
  <LegacySales v-if="legacy" />
  <template v-else>
  <FilterBar role="search">
    <template #main>
      <div class="field"><label for="f-number">Nº da venda</label><input id="f-number" v-model="filters.number" inputmode="numeric" @input="page = 1" /></div>
      <!-- Atalhos de dia ao lado das datas que eles preenchem. -->
      <div class="field days" role="group" aria-labelledby="f-day">
        <span id="f-day" class="group-label">Dia</span>
        <div class="segmented">
          <button v-for="d in days" :key="d.label" type="button" :aria-pressed="isDay(d.offset)" @click="pickDay(d.offset)">{{ d.label }}</button>
        </div>
      </div>
    </template>
    <div class="field">
      <label for="f-status">Situação</label>
      <select id="f-status" v-model="filters.status" @change="page = 1">
        <option value="">Todas</option><option value="open">Em aberto</option><option value="completed">Finalizadas</option><option value="canceled">Canceladas</option>
      </select>
    </div>
    <div class="field"><label for="f-from">De</label><input id="f-from" v-model="filters.from" type="date" @change="page = 1" /></div>
    <div class="field"><label for="f-to">Até</label><input id="f-to" v-model="filters.to" type="date" @change="page = 1" /></div>
    <div class="field">
      <label for="f-payment">Pagamento</label>
      <select id="f-payment" v-model="filters.payment" @change="page = 1">
        <option value="">Todos</option>
        <option v-for="m in methods.data.value" :key="m.code" :value="m.code">{{ m.name }}</option>
      </select>
    </div>
    <BranchFilter v-if="isAdmin" v-model="filters.branch_id" @change="page = 1" />
  </FilterBar>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    empty-message="Nenhuma venda com esses filtros."
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Cliente'">
        <thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th class="wide-only">Vendedor</th><th class="wide-only">Pagamento</th><th v-if="isAdmin" class="wide-only">Loja</th><th>Situação</th><th class="right">Total</th></tr></thead>
        <tbody>
          <tr v-for="o in list.data.value?.items" :key="o.id" class="clickable" @click="router.push({ name: 'order', params: { id: o.id } })">
            <td><RouterLink :to="{ name: 'order', params: { id: o.id } }" class="num" @click.stop>{{ o.number }}</RouterLink></td>
            <td>{{ dateTime(o.completed_at ?? o.created_at) }}</td>
            <td>{{ o.customer ?? 'Consumidor final' }}</td>
            <td class="wide-only">{{ o.seller }}</td>
            <td class="wide-only">{{ o.payments }}</td>
            <td v-if="isAdmin" class="wide-only">{{ o.branch }}</td>
            <td><span class="badge" :class="o.status">{{ ORDER_STATUS[o.status] }}</span></td>
            <td class="right">{{ money(o.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  </template>
  <DetailDialog title="Venda" :component="OrderDetail" @closed="list.reload" />
</template>

<style scoped>
/* Abas de origem: sublinhadas, para não se confundirem com os botões de ação do topo. */
.tabs {
  display: flex;
  gap: var(--space-3);
  border-bottom: 1px solid var(--border-light);
  margin-bottom: var(--space-3);
}
.tabs button {
  border: none;
  border-bottom: 3px solid transparent;
  border-radius: 0;
  background: none;
  color: var(--text-muted);
  padding: 0 var(--space-1);
  margin-bottom: -1px;
}
.tabs button:hover {
  color: var(--text);
}
.tabs button[aria-pressed='true'] {
  color: var(--text);
  border-bottom-color: var(--tint);
}
.days {
  flex: 0 0 auto;
}
.group-label {
  display: block;
  font-weight: 600;
  margin-bottom: var(--space-1);
}
</style>
