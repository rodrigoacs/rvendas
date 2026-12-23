<script setup>
// Quanto comprar: a venda por dia do período dá quanto precisa ter para cobrir 30, 60 ou 90 dias;
// o que falta, descontado o estoque de hoje, é a compra sugerida.
import { ref } from 'vue';
import { api } from '../api/client.js';
import { quantity as qty, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import LoadState from './LoadState.vue';
import Pagination from './Pagination.vue';

const props = defineProps({ query: { type: Object, required: true } });
const days = ref(30);
const page = ref(1);
const list = useLoader(
  () => api.get(`/analytics/purchase?${new URLSearchParams({ ...props.query, days: days.value, page: page.value, per_page: 20 })}`),
  { watchSource: () => [props.query, days.value, page.value] },
);
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
function pick(n) {
  days.value = n;
  page.value = 1;
}
</script>

<template>
  <div class="segmented" role="group" aria-label="Cobrir quantos dias">
    <UButton variant="segment" v-for="n in [30, 60, 90]" :key="n" :aria-pressed="days === n" @click="pick(n)">Cobrir {{ n }} dias</UButton>
  </div>
  <p class="muted hint">
    Venda por dia: quantidade vendida no período ÷ dias do período. Comprar: venda por dia × {{ days }} dias, menos o estoque de hoje.
  </p>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    empty-message="Nenhum produto vendido no período."
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Produto'">
        <thead><tr><th>Produto</th><th class="right">Vendido</th><th class="right">Por dia</th><th class="right">Estoque</th><th class="right">Cobertura</th><th class="right">Comprar</th></tr></thead>
        <tbody>
          <tr v-for="p in list.data.value?.items" :key="p.id">
            <td>{{ withBrand(p) }}</td>
            <td class="right num">{{ qty(p.sold, p.unit) }}</td>
            <td class="right num">{{ decimal.format(p.per_day) }}</td>
            <td class="right num" :class="{ 'negative-value': p.stock < 0 }">{{ qty(p.stock, p.unit) }}</td>
            <td class="right num">{{ p.coverage_days == null ? '' : `${p.coverage_days} dias` }}</td>
            <td class="right num"><strong>{{ p.buy > 0 ? qty(p.buy, p.unit) : 'nada' }}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
</template>

<style scoped>
.hint {
  font-size: 0.9rem;
}
td.num {
  white-space: nowrap;
}
</style>
