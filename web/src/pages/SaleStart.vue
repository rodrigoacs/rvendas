<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import DaySummary from '../components/DaySummary.vue';
import LoadState from '../components/LoadState.vue';
import { dateTime, money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { isAdmin } = useSession();
const router = useRouter();
const open = useLoader(() => api.get('/orders?status=open&per_page=20'));
const error = ref(null);

async function start() {
  try {
    const order = await api.post('/orders', {});
    router.push({ name: 'sale-order', params: { id: order.id } });
  } catch (e) {
    error.value = e.message;
  }
}
</script>

<template>
  <div class="page-header">
    <h1>Nova venda</h1>
    <button type="button" class="primary" @click="start">Começar venda</button>
  </div>
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>

  <DaySummary />

  <h2>Vendas em aberto e orçamentos</h2>
  <LoadState
    :loading="open.loading.value"
    :error="open.error.value"
    :empty="open.data.value?.items.length === 0"
    empty-message="Nenhuma venda em aberto. As vendas começadas e não finalizadas aparecem aqui para continuar."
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
            <td class="wide-only">{{ dateTime(o.created_at) }}</td>
            <td class="right">{{ money(o.total) }}</td>
            <td><RouterLink :to="{ name: 'sale-order', params: { id: o.id } }" class="button">Continuar</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>
</template>
