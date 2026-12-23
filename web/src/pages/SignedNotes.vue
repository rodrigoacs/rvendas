<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppSelect from '../components/AppSelect.vue';
import BranchFilter from '../components/BranchFilter.vue';
import DetailDialog from '../components/DetailDialog.vue';
import FilterBar from '../components/FilterBar.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import SignedNoteDetail from '../components/SignedNoteDetail.vue';
import { shortDateTime, money } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const route = useRoute();
const { isAdmin } = useSession();
// ?q= vem da ficha do cliente ("N notas em aberto").
const filters = reactive({ q: route.query.q ?? '', status: 'open', branch_id: '' });
const STATUSES = [{ value: 'open', label: 'Em aberto' }, { value: 'paid', label: 'Quitadas' }, { value: 'all', label: 'Todas' }];
const page = ref(1);
const list = useLoader(
  () => api.get(`/signed-notes?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: page.value })}`),
  { watchSource: () => [{ ...filters }, page.value], delay: 250 },
);
const open = (n) => router.replace({ query: { open: n.id } });
</script>

<template>
  <div class="page-header">
    <h1>Notas assinadas</h1>
  </div>
  <FilterBar role="search">
    <template #main>
      <div class="field"><label for="f-q">Cliente ou nº da venda</label><UInput id="f-q" v-model="filters.q" type="search" @input="page = 1" /></div>
    </template>
    <div class="field">
      <label for="f-status">Situação</label>
      <AppSelect id="f-status" v-model="filters.status" :items="STATUSES" @change="page = 1" />
    </div>
    <BranchFilter v-if="isAdmin" v-model="filters.branch_id" @change="page = 1" />
  </FilterBar>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="filters.status === 'open' && !filters.q ? 'Nenhuma nota assinada em aberto.' : 'Nenhuma nota com esses filtros.'"
    @retry="list.reload"
  >
    <p v-if="filters.status !== 'paid'" class="owed balance">
      Falta receber <strong>{{ money(list.data.value?.balance) }}</strong>{{ ' ' }}<span class="muted">em {{ list.data.value?.total }} {{ list.data.value?.total === 1 ? 'nota' : 'notas' }}</span>
    </p>
    <div class="table-scroll">
      <table v-stack="'Cliente'">
        <thead><tr><th>Venda</th><th>Data</th><th>Cliente</th><th v-if="isAdmin" class="wide-only">Loja</th><th class="right">Valor</th><th class="right">Pago</th><th class="right">Falta</th></tr></thead>
        <tbody>
          <tr v-for="n in list.data.value?.items" :key="n.id" class="clickable" @click="open(n)">
            <td><RouterLink :to="{ query: { open: n.id } }" class="num" replace @click.stop>{{ n.number }}</RouterLink></td>
            <td>{{ shortDateTime(n.completed_at) }}</td>
            <td>{{ n.customer }}</td>
            <td v-if="isAdmin" class="wide-only">{{ n.branch }}</td>
            <td class="right">{{ money(n.amount) }}</td>
            <td class="right">{{ money(n.paid) }}</td>
            <td class="right"><strong>{{ money(n.balance) }}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  <DetailDialog title="Nota assinada" :component="SignedNoteDetail" @closed="list.reload" />
</template>

<style scoped>
.owed {
  font-size: 1.25rem;
  margin: var(--space-3) 0;
}
</style>
