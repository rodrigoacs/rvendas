<script setup>
// Metas do mês por vendedor: realizado, o que falta e quantas vendas faltam para bater.
// O admin grava a meta de cada um ali mesmo. Com `actions`, mostra a sugestão de ação de cada vendedor.
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import { money, parseNumber } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';
import LoadState from './LoadState.vue';

const props = defineProps({
  month: { type: String, required: true }, // AAAA-MM
  branchId: { type: [String, Number], default: '' },
  actions: Boolean,
});
const { isAdmin } = useSession();
const goals = useLoader(async () => {
  const [data, users] = await Promise.all([
    api.get(`/analytics/goals?${new URLSearchParams({ month: props.month, ...(props.branchId && { branch_id: props.branchId }) })}`),
    isAdmin.value ? api.get('/users?per_page=200') : { items: [] },
  ]);
  // O admin vê também quem ainda não vendeu no mês, para dar a meta antes.
  const names = new Set(data.sellers.map((s) => s.seller));
  const missing = users.items.filter((u) => u.active && !names.has(u.name)).map((u) => ({ seller: u.name, goal: null, revenue: 0, sales: 0 }));
  return { ...data, sellers: [...data.sellers, ...missing] };
}, { watchSource: () => [props.month, props.branchId] });

const d = computed(() => goals.data.value);
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('pt-BR');
// Ticket de quem não vendeu no mês: o de todos juntos.
const overallTicket = computed(() => {
  const all = d.value?.sellers ?? [];
  const sales = all.reduce((s, x) => s + x.sales, 0);
  return sales ? all.reduce((s, x) => s + x.revenue, 0) / sales : 0;
});
const rows = computed(() => (d.value?.sellers ?? []).map((s) => {
  const missing = s.goal == null ? null : Math.max(0, s.goal - s.revenue);
  const ticket = s.sales ? s.revenue / s.sales : overallTicket.value;
  const salesNeeded = missing && ticket ? Math.ceil(missing / ticket) : 0;
  return {
    ...s,
    missing,
    salesNeeded,
    perDay: missing && d.value.days_left ? missing / d.value.days_left : null,
    // Regras da proposta do painel: o que fazer conforme a distância da meta.
    action: s.goal == null ? '' : missing === 0 ? 'Meta batida: foco em ticket com itens da classe A.'
      : salesNeeded <= 15 ? 'Fechar os orçamentos abertos e chamar a carteira.' : 'Reativar clientes sumidos e visitar os 10 maiores.',
  };
}));
const total = computed(() => {
  const withGoal = rows.value.filter((r) => r.goal != null);
  const goal = withGoal.reduce((s, r) => s + r.goal, 0);
  return { goal, revenue: withGoal.reduce((s, r) => s + r.revenue, 0), missing: withGoal.reduce((s, r) => s + r.missing, 0) };
});

const drafts = ref({});
const status = ref({});
async function save(row) {
  const text = drafts.value[row.seller];
  if (text === undefined) return;
  const amount = text.trim() === '' ? '' : parseNumber(text);
  if (Number.isNaN(amount)) {
    status.value = { [row.seller]: { error: 'Valor inválido' } };
    return;
  }
  try {
    const saved = await api.put('/analytics/goals', { month: props.month, seller: row.seller, amount });
    const fresh = new Map(saved.sellers.map((s) => [s.seller, s]));
    goals.data.value.sellers = goals.data.value.sellers.map((s) => fresh.get(s.seller) ?? { ...s, goal: null });
    delete drafts.value[row.seller];
    status.value = { [row.seller]: { ok: true } };
  } catch (e) {
    status.value = { [row.seller]: { error: e.message } };
  }
}
const goalText = (row) => drafts.value[row.seller] ?? (row.goal == null ? '' : String(row.goal).replace('.', ','));
</script>

<template>
  <LoadState :loading="goals.loading.value && !d" :error="goals.error.value" :empty="d?.sellers.length === 0" empty-message="Nenhum vendedor no mês." @retry="goals.reload">
    <p v-if="d" class="summary">
      <template v-if="total.goal">
        Meta da equipe <strong>{{ money(total.goal) }}</strong>, realizado <strong>{{ money(total.revenue) }}</strong> ({{ pct.format(total.revenue / total.goal) }}).
        <template v-if="total.missing">Faltam {{ money(total.missing) }}<template v-if="d.days_left"> em {{ d.days_left }} {{ d.days_left === 1 ? 'dia' : 'dias' }}</template>.</template>
      </template>
      <template v-else>Nenhuma meta no mês.<template v-if="isAdmin"> Digite a meta de cada vendedor na tabela.</template></template>
    </p>
    <div class="table-scroll">
      <table v-stack="'Vendedor'">
        <thead>
          <tr>
            <th>Vendedor</th><th class="right">Meta</th><th class="right">Realizado</th><th class="right">Falta</th>
            <th class="right">Vendas para bater</th><th class="right">Por dia</th><th v-if="actions">Sugestão</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.seller">
            <td>{{ r.seller }}</td>
            <td class="right">
              <template v-if="isAdmin">
                <UInput
                  class="goal num"
                  :ui="{ base: 'text-right' }"
                  inputmode="decimal"
                  :model-value="goalText(r)"
                  :aria-label="`Meta de ${r.seller} em reais`"
                  placeholder="sem meta"
                  @input="drafts[r.seller] = $event.target.value"
                  @change="save(r)"
                  @keydown.enter.prevent="save(r)"
                />
                <small v-if="status[r.seller]?.ok" class="saved" role="status">Salvo</small>
                <small v-if="status[r.seller]?.error" class="negative-value" role="alert">{{ status[r.seller].error }}</small>
              </template>
              <template v-else>{{ r.goal == null ? 'sem meta' : money(r.goal) }}</template>
            </td>
            <td class="right num">{{ money(r.revenue) }}<small v-if="r.goal" class="muted"> ({{ pct.format(r.revenue / r.goal) }})</small></td>
            <td class="right num">{{ r.missing == null ? '' : money(r.missing) }}</td>
            <td class="right num">{{ r.missing ? int.format(r.salesNeeded) : '' }}</td>
            <td class="right num">{{ r.perDay == null ? '' : money(r.perDay) }}</td>
            <td v-if="actions">{{ r.action }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="muted hint">Vendas para bater: o que falta ÷ ticket médio do vendedor no mês. Por dia: o que falta ÷ dias que restam no mês.</p>
  </LoadState>
</template>

<style scoped>
.goal {
  width: 9rem;
}
.saved {
  display: block;
  color: var(--ok);
}
.summary {
  margin: 0 0 var(--space-2);
}
.hint {
  font-size: 0.9rem;
}
</style>
