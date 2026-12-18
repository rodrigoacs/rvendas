<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import DetailDialog from '../components/DetailDialog.vue';
import FilterBar from '../components/FilterBar.vue';
import ProductDetail from '../components/ProductDetail.vue';
import ProductForm from '../components/ProductForm.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const { can } = useSession();
const categories = useLoader(() => api.get('/categories'));
const filters = reactive({ q: '', category_id: '', below: '', missing_shipping_data: false, inactive: false });
const page = ref(1);

function query() {
  const p = new URLSearchParams({ page: page.value });
  if (filters.q.trim()) p.set('q', filters.q.trim());
  if (filters.category_id) p.set('category_id', filters.category_id);
  if (filters.below !== '') p.set('below', filters.below);
  if (filters.missing_shipping_data) p.set('missing_shipping_data', 'true');
  if (filters.inactive) p.set('active', 'false');
  return p;
}
const list = useLoader(() => api.get(`/products?${query()}`), { watchSource: () => [{ ...filters }, page.value], delay: 250 });
</script>

<template>
  <div class="page-header">
    <h1>Produtos</h1>
    <RouterLink v-if="can('manage_products')" :to="{ name: 'product-new' }" class="button primary">Cadastrar produto</RouterLink>
  </div>
  <FilterBar role="search" @input="page = 1" @change="page = 1">
    <template #main>
      <div class="field search"><label for="p-q">Buscar</label><input id="p-q" v-model="filters.q" type="search" placeholder="Nome, SKU ou código de barras" /></div>
    </template>
    <div class="field">
      <label for="p-cat">Categoria</label>
      <select id="p-cat" v-model="filters.category_id">
        <option value="">Todas</option>
        <option v-for="c in categories.data.value" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div class="field"><label for="p-below">Estoque abaixo de</label><input id="p-below" v-model="filters.below" inputmode="decimal" placeholder="Ex.: 5" /></div>
    <label class="check"><input v-model="filters.missing_shipping_data" type="checkbox" /> Falta dado de envio</label>
    <label class="check"><input v-model="filters.inactive" type="checkbox" /> Só inativos</label>
  </FilterBar>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    empty-message="Nenhum produto com esses filtros."
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Produto'">
        <thead>
          <tr><th>Produto</th><th class="wide-only">Categoria</th><th class="right">Estoque</th><th class="right">Preço</th><th v-if="can('view_cost')" class="right wide-only">Custo</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in list.data.value?.items" :key="p.id" class="clickable" @click="router.push({ name: 'product', params: { id: p.id } })">
            <td>
              <RouterLink :to="{ name: 'product', params: { id: p.id } }" @click.stop>{{ withBrand(p) }}</RouterLink><br />
              <small class="muted">{{ p.sku }}<template v-if="p.ean"> · {{ p.ean }}</template></small>
              <span v-if="!p.active" class="badge canceled">inativo</span>
            </td>
            <td class="wide-only">{{ p.category }}</td>
            <td class="right" :class="{ 'negative-value': p.stock < 0 }">{{ qty(p.stock, p.unit) }}</td>
            <td class="right">{{ p.price === null ? 'sem preço' : money(p.price) }}</td>
            <td v-if="can('view_cost')" class="right wide-only">{{ money(p.cost) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  <DetailDialog title="Produto" :component="ProductDetail" :form="can('manage_products') ? ProductForm : null" @closed="list.reload" />
</template>
