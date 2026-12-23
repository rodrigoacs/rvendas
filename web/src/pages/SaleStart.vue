<script setup>
// Nova venda: o campo de produto já está aqui, com foco. O primeiro código lido cria a venda com o
// item (useStartSale); a busca por nome cria a venda e abre o produto para conferir.
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppNotice from '../components/AppNotice.vue';
import DaySummary from '../components/DaySummary.vue';
import LoadState from '../components/LoadState.vue';
import ShortcutBar from '../components/ShortcutBar.vue';
import StartSaleField from '../components/StartSaleField.vue';
import { money, shortDateTime } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';
import { useShortcuts } from '../composables/useShortcuts.js';

const route = useRoute();
const router = useRouter();
const { isAdmin } = useSession();
const open = useLoader(() => api.get('/orders?status=open&per_page=20'));
const productSearch = ref(null);
const clear = () => productSearch.value?.clear();

useShortcuts({ product: () => productSearch.value?.focus(), clear });

// Voltando do fim da venda (?done=id): faixa com a venda, o troco e se a notinha saiu.
const doneId = route.query.done;
const last = useLoader(() => (doneId ? api.get(`/orders/${doneId}`) : null));
const lastChange = computed(() => last.data.value?.payments.reduce((t, p) => t + Number(p.change || 0), 0) ?? 0);
const lastPrinted = doneId && sessionStorage.getItem(`rv_printed_${doneId}`);

// Orçamento é uma venda aberta impressa como orçamento: abre uma venda vazia (a API reaproveita a
// vazia que já existir) e segue para ela.
const quoteError = ref('');
async function newQuote() {
  quoteError.value = '';
  try {
    const order = await api.post('/orders', {});
    router.push({ name: 'sale-order', params: { id: order.id } });
  } catch (e) {
    quoteError.value = e.message;
  }
}
</script>

<template>
  <AppNotice v-if="last.data.value" type="ok" class="last" role="status">
    <svg class="done-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    <p>
      <strong>Venda nº {{ last.data.value.number }} finalizada.</strong>
      {{ lastChange ? `Troco ${money(lastChange)}` : 'Sem troco' }}{{ lastPrinted ? ' · notinha impressa' : '' }}.
    </p>
    <RouterLink :to="{ name: 'order', params: { id: doneId } }">Ver venda</RouterLink>
  </AppNotice>

  <section class="block-box entry" aria-labelledby="entry-title">
    <h1 id="entry-title">Nova venda</h1>
    <StartSaleField ref="productSearch" big hide-label placeholder="Leia o código de barras ou digite o produto">
      <template #hint>
        <span>Código, SKU ou nome. Use 3*CIM-50 para lançar 3 de uma vez.</span>
        <UButton variant="link" @click="newQuote">Fazer orçamento</UButton>
      </template>
    </StartSaleField>
    <AppNotice v-if="quoteError" type="error" role="alert">{{ quoteError }}</AppNotice>
  </section>

  <DaySummary />

  <div class="open-head">
    <h2>Em aberto e orçamentos</h2>
    <RouterLink :to="{ name: 'cash-closing' }" target="_blank">Fechamento de caixa</RouterLink>
  </div>
  <LoadState
    :loading="open.loading.value"
    :error="open.error.value"
    :empty="open.data.value?.items.length === 0"
    empty-message="Nenhuma venda em aberto."
    @retry="open.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Cliente'">
        <thead>
          <tr><th>Nº</th><th>Cliente</th><th class="wide-only">Vendedor</th><th v-if="isAdmin" class="wide-only">Loja</th><th class="wide-only">Começada em</th><th class="right">Total</th><th><span class="visually-hidden">Ação</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="o in open.data.value?.items" :key="o.id">
            <td class="num">{{ o.number }}</td>
            <td>{{ o.customer ?? 'Consumidor final' }}</td>
            <td class="wide-only">{{ o.seller }}</td>
            <td v-if="isAdmin" class="wide-only">{{ o.branch }}</td>
            <td class="wide-only">{{ shortDateTime(o.created_at) }}</td>
            <td class="right">{{ money(o.total) }}</td>
            <td><UButton :to="{ name: 'sale-order', params: { id: o.id } }">Continuar</UButton></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <!-- A barra é a mesma da venda: as teclas que só valem com a venda aberta aparecem desligadas. -->
  <ShortcutBar
    :items="[
      { action: 'product', text: 'Produto', run: () => productSearch?.focus() },
      { action: 'customer', text: 'Cliente', disabled: true },
      { action: 'receive', text: 'Receber', disabled: true },
      { action: 'finish', text: 'Finalizar', disabled: true },
      { action: 'clear', text: 'Limpar', run: clear },
    ]"
  />
</template>

<style scoped>
.last :deep([data-slot='description']) {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.last p {
  margin: 0;
  flex: 1;
}
.last a {
  color: var(--ok);
}
.done-mark {
  width: 1.2em;
  height: 1.2em;
  flex-shrink: 0;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.entry h1 {
  font-size: 1.15rem;
  margin-bottom: var(--space-2);
}
.open-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.open-head h2 {
  margin: 0;
  font-size: 1.05rem;
}
.open-head a {
  min-height: var(--target);
  display: inline-flex;
  align-items: center;
}
</style>
