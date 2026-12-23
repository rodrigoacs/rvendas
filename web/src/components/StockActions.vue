<script setup>
// Estoque, o que fazer: quanto dinheiro está no estoque, o giro do período e as três listas que
// viram ação (comprar, liquidar, repor logo). O carregamento vem de fora, porque o resumo do
// topo do painel usa os mesmos números.
import { computed } from 'vue';
import { apiUrl } from '../api/client.js';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import AppSelect from './AppSelect.vue';
import LoadState from './LoadState.vue';

const props = defineProps({
  state: { type: Object, required: true }, // useLoader de /analytics/stock
  query: { type: Object, required: true },
});
const list = defineModel('list', { type: String, default: 'below_min' });
const idleDays = defineModel('idleDays', { type: Number, default: 90 });

const IDLE_DAYS = [30, 60, 90, 180, 365].map((n) => ({ value: n, label: `${n} dias` }));
const d = computed(() => props.state.data.value);
const s = computed(() => d.value?.summary);
const int = new Intl.NumberFormat('pt-BR');
const times = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const dateBr = (date) => (date ? new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR') : '');

const TABS = computed(() => [
  { key: 'below_min', label: 'Abaixo do mínimo', count: s.value?.below_min },
  { key: 'idle', label: `Parados há ${idleDays.value} dias`, count: s.value?.idle },
  { key: 'coverage', label: 'Acabam em 15 dias', count: s.value?.coverage },
]);
const rows = computed(() => d.value?.lists[list.value] ?? []);
const total = computed(() => TABS.value.find((t) => t.key === list.value)?.count ?? 0);
const empty = computed(() => {
  if (list.value === 'below_min' && !s.value?.with_min_stock) {
    return 'Nenhum produto tem estoque mínimo. Preencha "Estoque mínimo" no cadastro dos produtos que não podem faltar e esta lista vira a sua lista de compra.';
  }
  return {
    below_min: 'Nenhum produto abaixo do mínimo.',
    idle: `Nenhum produto com estoque está há ${idleDays.value} dias sem vender.`,
    coverage: 'Nenhum produto que está vendendo acaba nos próximos 15 dias.',
  }[list.value];
});
const turnover = computed(() => d.value?.turnover);
const csv = computed(() => apiUrl('/analytics/stock.csv', { ...props.query, list: list.value, idle_days: idleDays.value }));
const perDay = (p) => qty(Math.round((Number(p.sold_30) / 30) * 10) / 10, p.unit);
</script>

<template>
  <LoadState :loading="state.loading.value && !d" :error="state.error.value" @retry="state.reload">
    <template v-if="d">
      <dl class="figures">
        <div>
          <dt>Estoque a custo</dt>
          <dd class="num">{{ money(s.value) }}</dd>
          <small>{{ int.format(s.in_stock) }} produtos com estoque<template v-if="s.in_stock_without_cost">; {{ int.format(s.in_stock_without_cost) }} sem custo ficam fora da conta</template>.</small>
        </div>
        <div>
          <dt>Giro no período</dt>
          <dd class="num">{{ turnover.ratio == null ? 'Sem base' : `${times.format(turnover.ratio)}×` }}</dd>
          <small v-if="turnover.ratio == null">Sem estoque registrado no período para comparar com o que saiu.</small>
          <small v-else>O custo vendido de {{ dateBr(turnover.from) }} a {{ dateBr(turnover.to) }} cobriu o estoque médio {{ times.format(turnover.ratio) }} vezes.</small>
        </div>
        <div>
          <dt>Parado há {{ idleDays }} dias</dt>
          <dd class="num">{{ money(s.idle_value) }}</dd>
          <small>{{ int.format(s.idle) }} produtos com estoque e sem venda.</small>
        </div>
      </dl>

      <div class="tabs segmented" role="group" aria-label="Lista">
        <UButton v-for="t in TABS" :key="t.key" variant="segment" :aria-pressed="list === t.key" @click="list = t.key">
          {{ t.label }} <span class="count num">{{ int.format(t.count) }}</span>
        </UButton>
      </div>

      <div class="table-head">
        <div v-if="list === 'idle'" class="field inline-box">
          <label for="idle-days">Sem venda há</label>
          <AppSelect id="idle-days" v-model="idleDays" class="days" :items="IDLE_DAYS" />
        </div>
        <p v-else class="muted">
          {{ list === 'below_min' ? 'Estoque no mínimo ou abaixo dele, o que mais falta primeiro.' : 'Pelo ritmo dos últimos 30 dias, o que acaba primeiro vem antes.' }}
        </p>
        <UButton v-if="rows.length" :href="csv" external download>Exportar lista completa</UButton>
      </div>

      <p v-if="!rows.length" class="block-box empty muted">{{ empty }}</p>
      <div v-else class="table-scroll" :class="{ stale: state.loading.value }">
        <table v-stack="'Produto'">
          <thead>
            <tr v-if="list === 'below_min'"><th>Produto</th><th class="right">Estoque</th><th class="right">Mínimo</th><th class="right">Vendido em 30 dias</th></tr>
            <tr v-else-if="list === 'idle'"><th>Produto</th><th class="right">Estoque</th><th>Última venda</th><th class="right">A custo</th></tr>
            <tr v-else><th>Produto</th><th class="right">Estoque</th><th class="right">Vende por dia</th><th class="right">Dura</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in rows" :key="p.id">
              <td><RouterLink :to="{ name: 'product', params: { id: p.id } }">{{ withBrand(p) }}</RouterLink></td>
              <td class="right num">{{ qty(p.stock, p.unit) }}</td>
              <template v-if="list === 'below_min'">
                <td class="right num">{{ qty(p.min_stock, p.unit) }}</td>
                <td class="right num">{{ p.sold_30 ? qty(p.sold_30, p.unit) : 'Nada' }}</td>
              </template>
              <template v-else-if="list === 'idle'">
                <td>{{ p.last_sale ? dateBr(p.last_sale) : 'Nunca vendeu' }}</td>
                <td class="right num">{{ p.stock_value == null ? 'sem custo' : money(p.stock_value) }}</td>
              </template>
              <template v-else>
                <td class="right num">{{ perDay(p) }}</td>
                <td class="right num">{{ times.format(p.coverage_days) }} dias</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="rows.length && total > rows.length" class="muted more">
        Mostrando {{ rows.length }} de {{ int.format(total) }}. A lista completa sai no CSV.
      </p>
    </template>
  </LoadState>
</template>

<style scoped>
.figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: var(--space-3);
  margin: 0 0 var(--space-4);
}
.figures dt {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.figures dd {
  margin: 0;
  font-size: 1.6rem;
  font-weight: 700;
  line-height: 1.2;
}
.figures small {
  display: block;
  color: var(--text-muted);
  font-size: 0.85rem;
  margin-top: 2px;
}
.tabs {
  margin-bottom: var(--space-3);
}
.tabs button {
  white-space: normal;
}
.count {
  font-weight: 400;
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
.inline-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
.inline-box :deep(.days) {
  width: 8rem;
}
.inline-box label {
  margin: 0;
  white-space: nowrap;
}
.empty {
  margin: 0;
}
.more {
  margin-top: var(--space-2);
  font-size: 0.9rem;
}
.stale {
  opacity: 0.55;
}
</style>
