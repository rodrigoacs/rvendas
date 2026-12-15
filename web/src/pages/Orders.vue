<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import BranchFilter from '../components/BranchFilter.vue';
import DetailDialog from '../components/DetailDialog.vue';
import OrderDetail from '../components/OrderDetail.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { ORDER_STATUS, dateTime, money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const { isAdmin } = useSession();
const filters = reactive({ number: '', status: '', from: '', to: '', branch_id: '' });
const page = ref(1);
const list = useLoader(
  () => api.get(`/orders?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value })}`),
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
</script>

<template>
  <div class="page-header">
    <h1>Vendas</h1>
    <RouterLink :to="{ name: 'sale' }" class="button primary">Nova venda</RouterLink>
  </div>
  <form class="filters" role="search" @submit.prevent>
    <div class="field"><label for="f-number">Nº da venda</label><input id="f-number" v-model="filters.number" inputmode="numeric" @input="page = 1" /></div>
    <div class="field">
      <label for="f-status">Situação</label>
      <select id="f-status" v-model="filters.status" @change="page = 1">
        <option value="">Todas</option><option value="open">Em aberto</option><option value="completed">Finalizadas</option><option value="canceled">Canceladas</option>
      </select>
    </div>
    <div class="field"><label for="f-from">De</label><input id="f-from" v-model="filters.from" type="date" @change="page = 1" /></div>
    <div class="field"><label for="f-to">Até</label><input id="f-to" v-model="filters.to" type="date" @change="page = 1" /></div>
    <BranchFilter v-if="isAdmin" v-model="filters.branch_id" @change="page = 1" />
  </form>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    empty-message="Nenhuma venda com esses filtros."
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table>
        <thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th class="wide-only">Vendedor</th><th v-if="isAdmin" class="wide-only">Loja</th><th>Situação</th><th class="right">Total</th></tr></thead>
        <tbody>
          <tr v-for="o in list.data.value?.items" :key="o.id" class="clickable" @click="router.push({ name: 'order', params: { id: o.id } })">
            <td><RouterLink :to="{ name: 'order', params: { id: o.id } }" class="num" @click.stop>{{ o.number }}</RouterLink></td>
            <td>{{ dateTime(o.completed_at ?? o.created_at) }}</td>
            <td>{{ o.customer ?? 'Consumidor final' }}</td>
            <td class="wide-only">{{ o.seller }}</td>
            <td v-if="isAdmin" class="wide-only">{{ o.branch }}</td>
            <td><span class="badge" :class="o.status">{{ ORDER_STATUS[o.status] }}</span></td>
            <td class="right">{{ money(o.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  <DetailDialog title="Venda" :component="OrderDetail" @closed="list.reload" />
</template>
