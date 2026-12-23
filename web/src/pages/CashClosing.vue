<script setup>
// Fechamento de caixa de um dia e de uma loja, para conferir a gaveta e as maquininhas e imprimir.
// Fica fora do layout, como a notinha: a página é o papel.
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppCheckbox from '../components/AppCheckbox.vue';
import AppNotice from '../components/AppNotice.vue';
import BranchFilter from '../components/BranchFilter.vue';
import LoadState from '../components/LoadState.vue';
import { money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const route = useRoute();
const router = useRouter();
const { isAdmin } = useSession();
const query = computed(() => Object.fromEntries(['date', 'branch_id'].filter((k) => route.query[k]).map((k) => [k, route.query[k]])));
const report = useLoader(async () => {
  const [closing, store] = await Promise.all([api.get(`/orders/cash-closing?${new URLSearchParams(query.value)}`), api.get('/store')]);
  return { closing, store };
}, { watchSource: () => query.value });
const r = computed(() => report.data.value?.closing);
const setQuery = (changes) => router.replace({ query: Object.fromEntries(Object.entries({ ...query.value, ...changes }).filter(([, v]) => v)) });

const pageStyle = document.createElement('style');
pageStyle.textContent = '@page { size: A4; margin: 15mm; }';
document.head.append(pageStyle);
onBeforeUnmount(() => pageStyle.remove());

const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
const time = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const print = () => window.print();
// O que sai no papel; na tela tudo continua aparecendo.
const printSellers = ref(true);
const printOrders = ref(true);
const now = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
// Dinheiro que deve estar na gaveta: o que foi pago em dinheiro (o troco já saiu do recebido).
const cash = computed(() => r.value?.payments.find((p) => p.code === 'cash'));
// Nota assinada paga em dinheiro também está na gaveta.
const noteCash = computed(() => r.value?.note_payments.find((p) => p.code === 'cash')?.total ?? 0);
const drawer = computed(() => (cash.value?.total ?? 0) + noteCash.value);
</script>

<template>
  <div class="print-bar">
    <UButton color="primary" variant="solid" @click="print">Imprimir</UButton>
    <div class="field inline-box">
      <label for="cc-date">Dia</label>
      <UInput id="cc-date" type="date" :model-value="r?.date" @change="setQuery({ date: $event.target.value })" />
    </div>
    <AppCheckbox v-model="printSellers">Imprimir por vendedor</AppCheckbox>
    <AppCheckbox v-model="printOrders">Imprimir vendas do dia</AppCheckbox>
    <BranchFilter v-if="isAdmin" :model-value="query.branch_id ?? ''" class="inline-box" @update:model-value="(v) => setQuery({ branch_id: v })" />
    <UButton :to="{ name: 'orders' }">Voltar para as vendas</UButton>
  </div>

  <LoadState :loading="report.loading.value && !r" :error="report.error.value" @retry="report.reload">
    <article v-if="r" class="sheet">
      <header>
        <h1>Fechamento de caixa</h1>
        <p class="when">{{ day(r.date) }} · {{ r.branch ?? 'Todas as lojas' }}</p>
        <p class="muted">{{ report.data.value.store.trade_name }} · emitido em {{ now }}</p>
      </header>

      <AppNotice v-if="r.still_open" type="warning" role="status">
        {{ r.still_open }} {{ r.still_open === 1 ? 'venda está' : 'vendas estão' }} em aberto e não {{ r.still_open === 1 ? 'entra' : 'entram' }} neste fechamento.
      </AppNotice>

      <section class="total">
        <p class="label">Total vendido</p>
        <p class="value">{{ money(r.totals.total) }}</p>
        <p class="muted">
          {{ r.totals.orders }} {{ r.totals.orders === 1 ? 'venda finalizada' : 'vendas finalizadas' }}
          <template v-if="Number(r.totals.discount)"> · descontos de {{ money(r.totals.discount) }} sobre {{ money(r.totals.subtotal) }}</template>
        </p>
      </section>

      <h2>Por forma de pagamento</h2>
      <p v-if="!r.payments.length" class="muted">Nenhuma venda finalizada neste dia.</p>
      <table v-else>
        <thead><tr><th>Forma</th><th class="right">Vendas</th><th class="right">Valor</th><th class="right">Taxa</th></tr></thead>
        <tbody>
          <tr v-for="p in r.payments" :key="p.code">
            <td>{{ p.name }}</td><td class="right">{{ p.orders }}</td><td class="right">{{ money(p.total) }}</td>
            <td class="right">{{ Number(p.fee) ? money(p.fee) : '' }}</td>
          </tr>
        </tbody>
      </table>

      <template v-if="r.note_payments.length">
        <h2>Recebido de notas assinadas</h2>
        <p class="muted">Não entram no total vendido: a venda já foi contada no dia em que foi feita.</p>
        <table>
          <thead><tr><th>Forma</th><th class="right">Recebimentos</th><th class="right">Valor</th></tr></thead>
          <tbody>
            <tr v-for="p in r.note_payments" :key="p.code"><td>{{ p.name }}</td><td class="right">{{ p.payments }}</td><td class="right">{{ money(p.total) }}</td></tr>
          </tbody>
        </table>
      </template>
      <p v-if="drawer" class="drawer">
        <strong>Dinheiro na gaveta: {{ money(drawer) }}</strong>
        <span v-if="cash?.received" class="muted"> (vendas: recebido {{ money(cash.received) }}, troco {{ money(cash.change) }})</span>
        <span v-if="noteCash" class="muted"> (notas assinadas: {{ money(noteCash) }})</span>
      </p>

      <section :class="{ 'screen-only': !printSellers }">
        <h2>Por vendedor</h2>
        <p v-if="!r.sellers.length" class="muted">Nenhuma venda finalizada neste dia.</p>
        <table v-else>
          <thead><tr><th>Vendedor</th><th class="right">Vendas</th><th class="right">Valor</th></tr></thead>
          <tbody>
            <tr v-for="s in r.sellers" :key="s.name"><td>{{ s.name }}</td><td class="right">{{ s.orders }}</td><td class="right">{{ money(s.total) }}</td></tr>
          </tbody>
        </table>
      </section>

      <p class="canceled">
        Canceladas no dia: {{ r.canceled.orders }}<template v-if="r.canceled.orders"> ({{ money(r.canceled.total) }}, fora do total)</template>
      </p>

      <section :class="{ 'screen-only': !printOrders }">
        <h2>Vendas do dia</h2>
        <p v-if="!r.orders.length" class="muted">Nenhuma venda finalizada neste dia.</p>
        <table v-else v-stack="'Cliente'" class="orders">
          <thead><tr><th>Nº</th><th>Hora</th><th>Cliente</th><th>Pagamento</th><th class="right">Total</th></tr></thead>
          <tbody>
            <tr v-for="o in r.orders" :key="o.id">
              <td>{{ o.number }}</td><td>{{ time(o.completed_at) }}</td><td>{{ o.customer ?? 'Consumidor final' }}</td>
              <td>{{ (o.payments ?? []).map((p) => `${p.name} ${money(p.amount)}`).join(', ') }}</td>
              <td class="right">{{ money(o.total) }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <div class="signatures">
        <p>Conferido por</p>
        <p>Assinatura</p>
      </div>
    </article>
  </LoadState>
</template>

<style scoped>
.print-bar .inline-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
.print-bar .inline-box label {
  margin: 0;
}
.sheet {
  max-width: 48rem;
  margin: var(--space-3) auto;
  padding: var(--space-4);
  background: #fff;
  color: #000;
  border: 1px solid var(--border-light);
  border-radius: var(--radius);
}
header h1 {
  margin-bottom: var(--space-1);
}
.when {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
}
.total {
  margin: var(--space-4) 0;
}
.total p {
  margin: 0;
}
.total .label {
  color: var(--text-muted);
}
.total .value {
  font-size: 2.4rem;
  font-weight: 700;
  letter-spacing: -0.02em;
}
h2 {
  margin-top: var(--space-4);
  font-size: 1.1rem;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  padding: var(--space-1) var(--space-2);
}
.right {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.drawer {
  margin-top: var(--space-2);
}
.canceled {
  margin-top: var(--space-4);
}
.orders {
  font-size: 0.9rem;
}
/* Nome de cliente ou forma de pagamento comprida quebra em vez de empurrar a folha. */
.orders td {
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.signatures {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-5);
  margin-top: var(--space-5);
}
.signatures p {
  padding-top: var(--space-2);
  border-top: 1px solid #000;
  text-align: center;
}
/* Em cartões (v-stack), a célula não tem respiro próprio. */
@media screen and (max-width: 700px) {
  table[data-stack] td {
    padding: 0;
  }
}
/* Celular: a folha encosta mais nas bordas para as tabelas caberem sem rolar de lado. */
@media screen and (max-width: 600px) {
  .sheet {
    margin: var(--space-2);
    padding: var(--space-3) var(--space-2);
  }
  th,
  td {
    padding: var(--space-1);
  }
}
@media print {
  .screen-only {
    display: none;
  }
  .sheet {
    margin: 0;
    padding: 0;
    border: none;
    max-width: none;
  }
}
</style>
