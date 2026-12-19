<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import DetailDialog from '../components/DetailDialog.vue';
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
// ?shortcut= vem do "O que fazer agora" do Desempenho, já com a lista filtrada.
const filters = reactive({ q: '', category_id: '', shortcut: useRoute().query.shortcut ?? '', missing_shipping_data: false, inactive: false });
const page = ref(1);

function query() {
  const p = new URLSearchParams({ page: page.value });
  if (filters.q.trim()) p.set('q', filters.q.trim());
  if (filters.category_id) p.set('category_id', filters.category_id);
  if (filters.shortcut) p.set(filters.shortcut, 'true');
  if (filters.missing_shipping_data) p.set('missing_shipping_data', 'true');
  if (filters.inactive) p.set('active', 'false');
  return p;
}
const list = useLoader(() => api.get(`/products?${query()}`), { watchSource: () => [{ ...filters }, page.value], delay: 250 });

// Atalhos do topo: o número é o que pede ação (repor, completar o custo); tocar filtra a lista.
const SHORTCUTS = [
  { key: 'below_min', label: 'Abaixo do mínimo', chip: 'Repor', tone: 'warn' },
  { key: 'missing_cost', label: 'Sem custo', chip: 'Sem custo', tone: 'bad', cost: true },
  { key: '', label: 'Ativos' },
];
const shortcuts = computed(() => SHORTCUTS.filter((s) => !s.cost || can('view_cost')));
const products = (n) => (n == null ? '–' : `${n.toLocaleString('pt-BR')} ${n === 1 ? 'produto' : 'produtos'}`);
function pick(key) {
  Object.assign(filters, { shortcut: filters.shortcut === key ? '' : key, inactive: false });
  page.value = 1;
}
const countOf = (key) => list.data.value?.counts[key || 'active'];
const belowMin = (p) => p.min_stock != null && Number(p.stock) < Number(p.min_stock);
const missingCost = (p) => can('view_cost') && !Number(p.cost);
const margin = (p) => (Number(p.price) && Number(p.cost) ? `${Math.round(((p.price - p.cost) / p.price) * 1000) / 10}%`.replace('.', ',') : '');
</script>

<template>
  <div class="page-header">
    <h1>Produtos</h1>
    <RouterLink v-if="can('manage_products')" :to="{ name: 'product-new' }" class="button primary">Cadastrar produto</RouterLink>
  </div>
  <!-- Resumo no topo: quantos repor e quantos sem custo. Tocar filtra a lista. -->
  <div class="shortcuts" role="group" aria-label="Resumo dos produtos">
    <button
      v-for="s in shortcuts"
      :key="s.label"
      type="button"
      class="shortcut"
      :aria-pressed="filters.shortcut === s.key && !filters.inactive"
      @click="pick(s.key)"
    >
      <span class="label">{{ s.label }}</span>
      <strong class="num" :class="s.tone">{{ products(countOf(s.key)) }}</strong>
    </button>
  </div>
  <form class="filters" role="search" @submit.prevent @input="page = 1" @change="page = 1">
    <div class="field search search-icon">
      <label for="p-q" class="visually-hidden">Buscar produto</label>
      <input id="p-q" v-model="filters.q" type="search" placeholder="Nome, SKU ou código de barras" />
    </div>
    <div class="field category">
      <label for="p-cat" class="visually-hidden">Categoria</label>
      <select id="p-cat" v-model="filters.category_id">
        <option value="">Todas as categorias</option>
        <option v-for="c in categories.data.value" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
    </div>
    <div class="chips" role="group" aria-label="Atalhos">
      <button v-for="s in shortcuts.filter((x) => x.chip)" :key="s.key" type="button" :aria-pressed="filters.shortcut === s.key" @click="pick(s.key)">{{ s.chip }}</button>
      <button type="button" :aria-pressed="filters.inactive" @click="(filters.inactive = !filters.inactive), (filters.shortcut = ''), (page = 1)">Inativos</button>
      <button type="button" :aria-pressed="filters.missing_shipping_data" @click="(filters.missing_shipping_data = !filters.missing_shipping_data), (page = 1)">Falta dado de envio</button>
    </div>
  </form>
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
          <tr><th>Produto</th><th class="wide-only">Categoria</th><th class="right">Estoque</th><th class="right">Preço</th><th v-if="can('view_cost')" class="right wide-only">Margem</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in list.data.value?.items" :key="p.id" class="clickable" @click="router.push({ name: 'product', params: { id: p.id } })">
            <td>
              <RouterLink :to="{ name: 'product', params: { id: p.id } }" class="name" @click.stop>{{ withBrand(p) }}</RouterLink><br />
              <small class="muted">{{ p.sku }}<template v-if="p.ean"> · {{ p.ean }}</template></small>
            </td>
            <td class="wide-only">{{ p.category ?? '—' }}</td>
            <!-- Selos só nas exceções, junto do número que explicam. -->
            <td class="right stock">
              <span v-if="!p.active" class="badge">inativo</span>
              <span v-if="missingCost(p)" class="badge canceled">sem custo</span>
              <span v-if="belowMin(p)" class="badge open">abaixo do mínimo</span>
              <span :class="{ 'negative-value': p.stock < 0 }">{{ qty(p.stock, p.unit) }}</span>
            </td>
            <td class="right">{{ p.price === null ? 'sem preço' : money(p.price) }}</td>
            <td v-if="can('view_cost')" class="right wide-only num">{{ margin(p) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>
  <DetailDialog title="Produto" :component="ProductDetail" :form="can('manage_products') ? ProductForm : null" @closed="list.reload" />
</template>

<style scoped>
/* Três cartões lado a lado: rótulo pequeno e o número em destaque, na cor do que pede ação. */
.shortcuts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.shortcut {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: var(--space-3);
  border: 2px solid transparent;
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font-weight: 400;
  text-align: left;
  white-space: normal;
}
.shortcut:hover {
  background: var(--surface);
  border-color: var(--border-light);
}
.shortcut[aria-pressed='true'] {
  border-color: var(--plate);
}
.label {
  font-size: 0.85rem;
  color: var(--text-muted);
}
.shortcut strong {
  font-size: 1.45rem;
  line-height: 1.15;
}
.warn {
  color: var(--yellow-text);
}
.bad {
  color: var(--error);
}
.filters {
  align-items: center;
}
.search {
  flex: 1 1 12rem;
}
.category {
  flex: 0 0 auto;
}
/* Atalhos da lista: botões de alternar; o ligado fica escuro, como o item atual do menu. */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.chips button {
  min-height: var(--target);
  font-size: 0.88rem;
  padding: 0 var(--space-2);
}
.chips button[aria-pressed='true'] {
  background: var(--plate);
  color: var(--on-plate);
  border-color: var(--plate);
}
/* Celular: os três cartões numa linha, menores; o resumo não empurra a lista para longe. */
@media (max-width: 600px) {
  .shortcuts {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
  }
  .shortcut {
    padding: var(--space-2);
  }
  .label {
    font-size: 0.75rem;
  }
  .shortcut strong {
    font-size: 1rem;
  }
  .category {
    flex: 1 1 100%;
  }
}
.name {
  color: var(--text);
  font-weight: 600;
  text-decoration: none;
}
.stock {
  white-space: nowrap;
}
.stock .badge {
  margin-right: var(--space-2);
}
</style>
