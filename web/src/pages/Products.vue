<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, imageUrl } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import AppCheckbox from '../components/AppCheckbox.vue';
import AppSelect from '../components/AppSelect.vue';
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
const { shortcut = '', brand = '' } = useRoute().query;
const { can } = useSession();
const categories = useLoader(() => api.get('/categories'));
const brands = useLoader(() => api.get('/products/brands'));
// Opção "sem" dos selects. Só um espaço: nenhuma marca é assim, porque a API apara o texto.
const NONE = ' ';
const categoryOptions = computed(() => [
  { value: '', label: 'Todas as categorias' }, { value: NONE, label: 'Sem categoria' },
  ...(categories.data.value ?? []).map((c) => ({ value: c.id, label: c.name })),
]);
const brandOptions = computed(() => [
  { value: '', label: 'Todas as marcas' }, { value: NONE, label: 'Sem marca' },
  ...(brands.data.value ?? []).map((b) => ({ value: b.name, label: b.name })),
]);
// ?brand= vem da tela de Marcas. ?shortcut= vem do "O que fazer agora" do Desempenho, já com a lista filtrada.
const filters = reactive({ q: '', category_id: '', brand, stock: '', shortcut, missing_shipping_data: false, inactive: false });
const page = ref(1);

function query() {
  const p = new URLSearchParams({ page: page.value });
  if (filters.q.trim()) p.set('q', filters.q.trim());
  if (filters.category_id === NONE) p.set('missing_category', 'true');
  else if (filters.category_id) p.set('category_id', filters.category_id);
  if (filters.brand === NONE) p.set('missing_brand', 'true');
  else if (filters.brand) p.set('brand', filters.brand);
  if (filters.stock) p.set('stock', filters.stock);
  if (filters.shortcut) p.set(filters.shortcut, 'true');
  if (filters.missing_shipping_data) p.set('missing_shipping_data', 'true');
  if (filters.inactive) p.set('active', 'false');
  return p;
}
const list = useLoader(() => api.get(`/products?${query()}`), { watchSource: () => [{ ...filters }, page.value], delay: 250 });

// Cartões do topo, entre os ativos: o total, o saldo (com, sem, negativo) e o que pede ação
// (contar, repor, completar custo, marca e categoria). Tocar filtra a lista; tocar de novo, ou em Ativos, limpa.
const STOCK = [
  { value: 'positive', label: 'Com estoque', option: 'Com estoque' },
  { value: 'zero', label: 'Sem estoque', option: 'Sem estoque' },
  { value: 'negative', label: 'Negativo', option: 'Estoque negativo', tone: 'bad' },
];
const STOCK_OPTIONS = [{ value: '', label: 'Qualquer estoque' }, ...STOCK.map((s) => ({ value: s.value, label: s.option }))];
const CARDS = [
  { label: 'Ativos', count: 'active' },
  ...STOCK.map((s) => ({ ...s, field: 'stock', count: `stock_${s.value}` })),
  { label: 'Nunca contado', field: 'shortcut', value: 'never_counted', count: 'never_counted' },
  { label: 'Repor', field: 'shortcut', value: 'below_min', count: 'below_min', tone: 'warn' },
  { label: 'Sem custo', field: 'shortcut', value: 'missing_cost', count: 'missing_cost', tone: 'bad', cost: true },
  { label: 'Sem marca', field: 'brand', value: NONE, count: 'missing_brand' },
  { label: 'Sem categoria', field: 'category_id', value: NONE, count: 'missing_category' },
];
const cards = computed(() => CARDS.filter((c) => !c.cost || can('view_cost')));
const products = (n) => (n == null ? '–' : n.toLocaleString('pt-BR')); // o rótulo do cartão já diz o que conta
const pressed = (c) => !filters.inactive && (c.field ? filters[c.field] === c.value : !CARDS.some((x) => x.field && filters[x.field] === x.value));
function pick(c) {
  const on = c.field && filters[c.field] !== c.value;
  // Um cartão por vez; a marca ou a categoria escolhida no filtro continua valendo.
  for (const k of ['brand', 'category_id']) if (filters[k] === NONE) filters[k] = '';
  Object.assign(filters, { shortcut: '', stock: '', inactive: false }, on ? { [c.field]: c.value } : {});
  page.value = 1;
}
const belowMin = (p) => p.min_stock != null && Number(p.stock) < Number(p.min_stock);
const missingCost = (p) => can('view_cost') && !Number(p.cost);
const margin = (p) => (Number(p.price) && Number(p.cost) ? `${Math.round(((p.price - p.cost) / p.price) * 1000) / 10}%`.replace('.', ',') : '');
</script>

<template>
  <div class="page-header">
    <h1>Produtos</h1>
    <UButton v-if="can('manage_products')" :to="{ name: 'product-new' }" color="primary" variant="solid">Cadastrar produto</UButton>
  </div>
  <!-- Resumo no topo: total, saldo e o que pede ação. Tocar filtra a lista. -->
  <div class="shortcuts" role="group" aria-label="Resumo dos produtos">
    <UButton v-for="c in cards" :key="c.label" class="shortcut" :aria-pressed="pressed(c)" @click="pick(c)">
      <span class="label">{{ c.label }}</span>
      <strong class="num" :class="list.data.value?.counts[c.count] ? c.tone : ''">{{ products(list.data.value?.counts[c.count]) }}</strong>
    </UButton>
  </div>
  <FilterBar role="search" @input="page = 1" @change="page = 1">
    <template #main>
      <div class="field search">
        <label for="p-q" class="visually-hidden">Buscar produto</label>
        <UInput id="p-q" icon="i-lucide-search" v-model="filters.q" type="search" placeholder="Nome, SKU ou código de barras" />
      </div>
    </template>
    <div class="field pick">
      <label for="p-cat" class="visually-hidden">Categoria</label>
      <AppSelect id="p-cat" v-model="filters.category_id" :items="categoryOptions" />
    </div>
    <div class="field pick">
      <label for="p-brand" class="visually-hidden">Marca</label>
      <AppSelect id="p-brand" v-model="filters.brand" :items="brandOptions" />
    </div>
    <div class="field pick">
      <label for="p-stock" class="visually-hidden">Estoque</label>
      <AppSelect id="p-stock" v-model="filters.stock" :items="STOCK_OPTIONS" />
    </div>
    <AppCheckbox v-model="filters.inactive" @change="filters.shortcut = ''">Inativos</AppCheckbox>
    <AppCheckbox v-model="filters.missing_shipping_data">Falta dado de envio</AppCheckbox>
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
          <tr><th>Produto</th><th class="wide-only">Categoria</th><th class="right">Estoque</th><th class="right">Preço</th><th v-if="can('view_cost')" class="right wide-only">Margem</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in list.data.value?.items" :key="p.id" class="clickable" @click="router.push({ name: 'product', params: { id: p.id } })">
            <td>
              <div class="with-photo">
                <img v-if="p.image" :src="imageUrl(p.image, { thumb: true })" alt="" width="44" height="44" loading="lazy" />
                <span v-else class="no-photo" aria-hidden="true"></span>
                <div>
                  <RouterLink :to="{ name: 'product', params: { id: p.id } }" class="name" @click.stop>{{ withBrand(p) }}</RouterLink><br />
                  <small class="muted">{{ p.sku }}<template v-if="p.ean"> · {{ p.ean }}</template></small>
                </div>
              </div>
            </td>
            <td class="wide-only">{{ p.category ?? '—' }}</td>
            <!-- Selos só nas exceções, junto do número que explicam. -->
            <td class="right stock">
              <AppBadge v-if="!p.active">inativo</AppBadge>
              <AppBadge v-if="missingCost(p)" status="canceled">sem custo</AppBadge>
              <AppBadge v-if="belowMin(p)" status="open">abaixo do mínimo</AppBadge>
              <span :class="{ 'negative-value': p.stock < 0 }">{{ qty(p.stock, p.unit) }}</span>
            </td>
            <td class="right">{{ p.price === null ? 'sem\u00a0preço' : money(p.price) }}</td>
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
/* Cartões lado a lado: rótulo pequeno e o número em destaque, na cor do que pede ação. */
.shortcuts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr)); /* os nove numa linha só no computador do balcão */
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.shortcut {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: var(--space-3) var(--space-2);
  border: 1px solid var(--border-light);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font-weight: 400;
  text-align: left;
  white-space: normal;
}
@media (min-width: 900px) {
  .filters .search {
    flex-basis: 15rem; /* o texto de exemplo cabe inteiro; as caixas de marcar descem juntas */
  }
}
/* Listas com largura fixa: a busca fica com o resto da faixa e nada anda ao escolher. */
.filters .pick {
  flex: 0 0 9.5rem;
}
.filters .pick:first-child {
  flex-basis: 10.5rem; /* "Todas as categorias" inteiro */
}
.shortcut:hover {
  background: var(--surface);
  border-color: var(--border);
}
.shortcut[aria-pressed='true'] {
  border-color: var(--text);
  box-shadow: inset 0 0 0 1px var(--text);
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
/* Celular: três cartões por linha, menores; o resumo não empurra a lista para longe. */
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
  .filters .pick,
  .filters .pick:first-child {
    flex: 1 1 10rem;
  }
}
.with-photo {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.with-photo img,
.no-photo {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 8px;
}
.no-photo {
  background: var(--hover); /* guarda o lugar: os nomes ficam alinhados com ou sem foto */
}
.name {
  color: var(--text);
  font-weight: 600;
}
.stock {
  white-space: nowrap;
}
.stock .badge {
  margin-right: var(--space-2);
}
</style>
