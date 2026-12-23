<script setup>
// Aba "Sistema antigo" da tela Vendas: o histórico importado do SIC, só para consulta.
// Não tem pagamento, loja nem baixa de estoque, por isso fica fora da lista e do fechamento de caixa.
import { reactive, ref } from 'vue';
import { api } from '../api/client.js';
import FilterBar from './FilterBar.vue';
import LoadState from './LoadState.vue';
import Pagination from './Pagination.vue';
import { money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const filters = reactive({ number: '', customer: '', from: '', to: '' });
const page = ref(1);
const list = useLoader(
  () => api.get(`/orders/legacy?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value })}`),
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR');
</script>

<template>
  <p class="muted note">Vendas importadas do sistema antigo, só para consulta: sem forma de pagamento e fora do fechamento de caixa.</p>
  <FilterBar role="search">
    <template #main>
      <div class="field search"><label for="l-customer">Cliente</label><UInput id="l-customer" v-model="filters.customer" type="search" @input="page = 1" /></div>
    </template>
    <div class="field"><label for="l-number">Nº no sistema antigo</label><UInput id="l-number" v-model="filters.number" inputmode="numeric" @input="page = 1" /></div>
    <div class="field"><label for="l-from">De</label><UInput id="l-from" v-model="filters.from" type="date" @change="page = 1" /></div>
    <div class="field"><label for="l-to">Até</label><UInput id="l-to" v-model="filters.to" type="date" @change="page = 1" /></div>
  </FilterBar>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    empty-message="Nenhuma venda do sistema antigo com esses filtros."
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Cliente'">
        <thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th>Itens</th><th class="wide-only">Vendedor</th><th class="right">Total</th></tr></thead>
        <tbody>
          <tr v-for="s in list.data.value?.items" :key="s.sale_key">
            <td class="num">{{ s.sale_key.slice(4) }}</td>
            <td>{{ day(s.sold_on) }}</td>
            <td>
              <RouterLink v-if="s.customer_id" :to="{ name: 'customer', params: { id: s.customer_id } }">{{ s.customer }}</RouterLink>
              <span v-else class="muted">Consumidor final</span>
            </td>
            <td>{{ s.products }}</td>
            <td class="wide-only">{{ s.seller ?? 'Sem vendedor' }}</td>
            <td class="right">{{ money(s.revenue) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
</template>

<style scoped>
.note {
  margin: 0 0 var(--space-2);
}
</style>
