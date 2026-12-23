<script setup>
import { reactive } from 'vue';
import { api } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import AppNotice from '../components/AppNotice.vue';
import BranchFilter from '../components/BranchFilter.vue';
import LoadState from '../components/LoadState.vue';
import { shortDateTime, money, today } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const now = today();
const period = reactive({ from: `${now.slice(0, 8)}01`, to: now, branch_id: '' });
const report = useLoader(() => api.get(`/reports/margin?${new URLSearchParams(Object.entries(period).filter(([, v]) => v))}`), {
  watchSource: () => ({ ...period }),
  delay: 300,
});
const pct = (p) => (p === null || p === undefined ? '' : `${p.toLocaleString('pt-BR')}%`);
</script>

<template>
  <h1>Margem das vendas</h1>
  <form class="filters" @submit.prevent>
    <div class="field"><label for="m-from">De</label><UInput id="m-from" v-model="period.from" type="date" /></div>
    <div class="field"><label for="m-to">Até</label><UInput id="m-to" v-model="period.to" type="date" /></div>
    <BranchFilter v-model="period.branch_id" />
  </form>
  <LoadState :loading="report.loading.value && !report.data.value" :error="report.error.value" @retry="report.reload">
    <template v-if="report.data.value">
      <section class="block-box total num" aria-label="Total do período">
        <p class="headline balance">
          Margem de {{ money(report.data.value.total.margin) }}
          <span v-if="report.data.value.total.margin_percent !== null">({{ pct(report.data.value.total.margin_percent) }} da receita)</span>
        </p>
        <p class="muted">
          {{ report.data.value.total.orders }} vendas finalizadas · receita {{ money(report.data.value.total.revenue) }} ·
          custo {{ money(report.data.value.total.cost) }} · taxas de cartão {{ money(report.data.value.total.fee) }}
        </p>
      </section>
      <AppNotice v-if="report.data.value.total.missing_cost" type="warning">
        Vendas marcadas "sem custo" têm produto sem custo cadastrado: a margem delas aparece maior do que é. Cadastre o custo no produto.
      </AppNotice>
      <p v-if="!report.data.value.orders.length" class="block-box muted">Nenhuma venda finalizada nesse período.</p>
      <div v-else class="table-scroll">
        <table v-stack>
          <thead><tr><th>Nº</th><th>Data</th><th class="wide-only">Cliente</th><th class="wide-only">Loja</th><th class="right">Receita</th><th class="right wide-only">Custo</th><th class="right wide-only">Taxas</th><th class="right">Margem</th><th class="right">%</th></tr></thead>
          <tbody>
            <tr v-for="o in report.data.value.orders" :key="o.id">
              <td><RouterLink :to="{ name: 'order', params: { id: o.id } }">{{ o.number }}</RouterLink></td>
              <td>{{ shortDateTime(o.completed_at) }}</td>
              <td class="wide-only">{{ o.customer ?? 'Consumidor final' }}</td>
              <td class="wide-only">{{ o.branch }}</td>
              <td class="right">{{ money(o.revenue) }}</td>
              <td class="right wide-only">{{ money(o.cost) }}<AppBadge v-if="o.missing_cost" status="missing">sem custo</AppBadge></td>
              <td class="right wide-only">{{ money(o.fee) }}</td>
              <td class="right" :class="{ 'negative-value': o.margin < 0 }">{{ money(o.margin) }}</td>
              <td class="right" :class="{ 'negative-value': o.margin < 0 }">{{ pct(o.margin_percent) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </LoadState>
</template>

<style scoped>
.total p {
  margin: 0;
}
.total .headline {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--text);
}
</style>
