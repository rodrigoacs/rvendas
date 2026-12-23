<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import DetailDialog from '../components/DetailDialog.vue';
import CustomerDetail from '../components/CustomerDetail.vue';
import CustomerForm from '../components/CustomerForm.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { addressLine } from '../composables/address.js';
import { document, phone } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const router = useRouter();
const q = ref('');
const page = ref(1);
const list = useLoader(
  () => api.get(`/customers?${new URLSearchParams({ ...(q.value.trim() && { q: q.value.trim() }), page: page.value })}`),
  { watchSource: () => [q.value, page.value], delay: 250 },
);
</script>

<template>
  <div class="page-header">
    <h1>Clientes</h1>
    <UButton :to="{ name: 'customer-new' }" color="primary" variant="solid">Cadastrar cliente</UButton>
  </div>
  <form class="filters" role="search" @submit.prevent>
    <div class="field search">
      <label for="customer-search" class="visually-hidden">Buscar cliente</label>
      <UInput id="customer-search" icon="i-lucide-search" v-model="q" type="search" placeholder="Nome, CPF/CNPJ, telefone ou e-mail" @input="page = 1" />
    </div>
  </form>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="q ? `Nenhum cliente encontrado para &quot;${q}&quot;.` : 'Nenhum cliente cadastrado ainda. Cadastre aqui ou na própria venda.'"
    @retry="list.reload"
  >
    <!-- No computador, linhas de altura única e área fixa com rolagem: a paginação não muda de lugar. -->
    <div class="table-scroll customers-table">
      <table v-stack="'Nome'">
        <thead><tr><th>Nome</th><th class="col-address">Endereço</th><th class="wide-only col-contact">Contato</th></tr></thead>
        <tbody>
          <tr v-for="c in list.data.value?.items" :key="c.id" class="clickable" @click="router.push({ name: 'customer', params: { id: c.id } })">
            <td :title="c.trade_name ? `${c.name} · ${c.trade_name}` : c.name">
              <RouterLink :to="{ name: 'customer', params: { id: c.id } }" @click.stop>{{ c.name }}</RouterLink>
              <AppBadge v-if="!c.active" status="canceled">inativo</AppBadge>
              <small v-if="c.trade_name" class="muted"> · {{ c.trade_name }}</small>
              <template v-if="c.document"><br /><small class="muted num">{{ document(c.document) }}</small></template>
            </td>
            <td :class="{ muted: !c.address }" :title="addressLine(c.address) || undefined">{{ addressLine(c.address) || 'Sem endereço' }}</td>
            <td class="wide-only" :title="c.email || undefined">
              {{ phone(c.mobile || c.phone) }}<small v-if="c.email" class="muted">{{ c.mobile || c.phone ? ' · ' : '' }}{{ c.email }}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  <DetailDialog title="Cliente" :component="CustomerDetail" :form="CustomerForm" @closed="list.reload" />
</template>

<style scoped>
/* Só na tabela: no celular os cartões do v-stack mostram o nome e o endereço inteiros. */
@media (min-width: 701px) {
  .customers-table {
    height: min(36rem, 65dvh);
    overflow-y: auto;
  }
  .customers-table table {
    table-layout: fixed;
  }
  .customers-table td {
    height: 3rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
@media (max-width: 700px) {
  .customers-table td {
    grid-column: 1 / -1;
  }
}
.col-address {
  width: 40%;
}
.col-contact {
  width: 25%;
}
</style>
