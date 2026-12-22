<script setup>
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import Autocomplete from '../components/Autocomplete.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import ProductImages from '../components/ProductImages.vue';
import Pagination from '../components/Pagination.vue';
import { MOVEMENT_TYPES, dateTime, fieldError, money, quantity as qty, withBrand } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { can, isAdmin } = useSession();
const { id } = defineProps({ id: { type: String, required: true } });
const emit = defineEmits(['cancel']); // fecha a ficha (DetailDialog)
const product = useLoader(() => api.get(`/products/${id}`));
const page = ref(1);
const movements = useLoader(() => api.get(`/stock/movements?product_id=${id}&per_page=20&page=${page.value}`), { watchSource: () => page.value });
const terms = useLoader(() => api.get('/price-terms'));
const otherTerms = computed(() => (terms.data.value ?? []).filter((t) => t.code !== 'cash'));
const prices = computed(() => otherTerms.value.filter((t) => product.data.value?.prices?.[t.code] != null));

const SHIPPING = { weight_kg: 'peso', height_cm: 'altura', width_cm: 'largura', length_cm: 'comprimento' };
const missingShipping = computed(() =>
  new Intl.ListFormat('pt-BR').format(Object.keys(SHIPPING).filter((k) => product.data.value?.[k] == null).map((k) => SHIPPING[k])));

// Unir: outro produto (a variação que o SIC tinha como produto à parte) vira uma condição deste.
const merging = ref(false);
const merges = ref(0); // a união traz as fotos do outro: recarrega a galeria
const source = ref(null);
const mergeTerm = ref('');
const mergeError = ref(null);
const { busy, guard } = useBusy();
function startMerge() {
  source.value = null;
  mergeTerm.value = '';
  mergeError.value = null;
  merging.value = true;
}
function pickSource(p) {
  const self = String(p.id) === String(id);
  source.value = self ? null : p;
  mergeError.value = self ? { fields: { product_id: 'Este é o próprio produto: escolha outro' } } : null;
}
const merge = guard(async () => {
  mergeError.value = null;
  try {
    product.data.value = await api.post(`/products/${id}/merge`, { product_id: source.value?.id, price_term: mergeTerm.value });
    merging.value = false;
    merges.value++;
    movements.reload();
  } catch (e) {
    mergeError.value = e;
  }
});

// Excluir é lógico (SPEC, seção 4): vendas e movimentações continuam apontando para o produto.
const deleting = ref(false);
const deleteError = ref(null);
const remove = guard(async () => {
  deleteError.value = null;
  try {
    await api.patch(`/products/${id}`, { active: false });
    deleting.value = false;
    emit('cancel');
  } catch (e) {
    deleteError.value = e.message;
  }
});
</script>

<template>
  <LoadState :loading="product.loading.value && !product.data.value" :error="product.error.value" @retry="product.reload">
    <template v-if="product.data.value">
      <div class="page-header">
        <h2>{{ withBrand(product.data.value) }} <span v-if="!product.data.value.active" class="badge canceled">inativo</span></h2>
        <div class="actions">
          <RouterLink v-if="can('manage_products')" :to="{ name: 'product-edit', params: { id } }" class="button primary">Editar produto</RouterLink>
          <RouterLink :to="{ name: 'stock', query: { product: id } }" class="button">Lançar entrada ou saída</RouterLink>
        </div>
      </div>

      <ProductImages :key="merges" :product-id="id" :name="withBrand(product.data.value)" />

      <section>
        <h3>Preço e estoque</h3>
        <dl class="facts">
          <div><dt>Estoque</dt><dd class="highlight num" :class="{ 'negative-value': product.data.value.stock < 0 }">{{ qty(product.data.value.stock, product.data.value.unit) }}</dd></div>
          <div><dt>Preço</dt><dd class="highlight num">{{ product.data.value.price === null ? 'sem\u00a0preço' : money(product.data.value.price) }}</dd></div>
          <div v-for="t in prices" :key="t.code"><dt>{{ t.name }}</dt><dd class="num">{{ money(product.data.value.prices[t.code]) }}</dd></div>
          <div v-if="can('view_cost')"><dt>Custo</dt><dd class="num">{{ money(product.data.value.cost) || 'sem custo' }}</dd></div>
          <div><dt>Estoque mínimo</dt><dd>{{ product.data.value.min_stock == null ? 'não definido' : qty(product.data.value.min_stock, product.data.value.unit) }}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Identificação</h3>
        <dl class="facts">
          <div><dt>SKU</dt><dd>{{ product.data.value.sku }}</dd></div>
          <div><dt>Código de barras</dt><dd>{{ product.data.value.ean || 'não tem' }}</dd></div>
          <div><dt>Marca</dt><dd>{{ product.data.value.brand || 'sem marca' }}</dd></div>
          <div><dt>Categoria</dt><dd>{{ product.data.value.category || 'sem categoria' }}</dd></div>
          <div v-if="product.data.value.ncm"><dt>NCM</dt><dd>{{ product.data.value.ncm }}</dd></div>
          <div v-if="product.data.value.legacy_code"><dt>Código no ERP antigo</dt><dd>{{ product.data.value.legacy_code }}</dd></div>
        </dl>
      </section>

      <section>
        <h3>Venda online</h3>
        <dl class="facts">
          <div><dt>À venda</dt><dd>{{ product.data.value.sell_online ? `Sim, disponível ${qty(product.data.value.available_online, product.data.value.unit)}` : 'Não' }}</dd></div>
          <div><dt>Reserva do balcão</dt><dd>{{ qty(product.data.value.counter_reserve, product.data.value.unit) }}</dd></div>
          <div v-if="missingShipping" class="wide"><dt>Falta para o envio</dt><dd class="missing-data">{{ missingShipping }}</dd></div>
        </dl>
      </section>

      <p v-if="can('view_analytics')"><RouterLink :to="{ name: 'performance', query: { product_id: id, from: 'all' } }">Ver vendas deste produto no Desempenho</RouterLink></p>
      <h3>Movimentações de estoque</h3>
      <LoadState
        :loading="movements.loading.value && !movements.data.value"
        :error="movements.error.value"
        :empty="movements.data.value?.total === 0"
        empty-message="Nenhuma movimentação ainda. O estoque começa numa entrada ou no inventário."
        @retry="movements.reload"
      >
        <div class="table-scroll">
          <table v-stack>
            <thead><tr><th>Data</th><th>Tipo</th><th class="right">Quantidade</th><th class="wide-only">Quem</th><th>Motivo / origem</th></tr></thead>
            <tbody>
              <tr v-for="m in movements.data.value?.items" :key="m.id">
                <td>{{ dateTime(m.created_at) }}</td>
                <td>{{ MOVEMENT_TYPES[m.type] }}<span v-if="m.forced" class="badge negative">sem estoque</span></td>
                <td class="right" :class="{ 'negative-value': m.quantity < 0 }">{{ m.quantity > 0 ? '+' : '' }}{{ qty(m.quantity) }}</td>
                <td class="wide-only">{{ m.user }}</td>
                <td>
                  <RouterLink v-if="m.order_id" :to="{ name: 'order', params: { id: m.order_id } }">Venda</RouterLink>
                  <RouterLink v-else-if="m.inventory_id" :to="{ name: 'inventory', params: { id: m.inventory_id } }">Inventário nº {{ m.inventory_id }}</RouterLink>
                  {{ m.reason }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Pagination :page="movements.data.value?.page" :per-page="movements.data.value?.per_page" :total="movements.data.value?.total" @go="(p) => (page = p)" />
      </LoadState>

      <!-- O que é raro fica no pé, longe do dia a dia. -->
      <div v-if="product.data.value.active" class="actions rare">
        <button v-if="can('manage_products')" type="button" @click="startMerge">Unir outro produto</button>
        <button v-if="isAdmin" type="button" class="danger quiet" @click="(deleteError = null), (deleting = true)">Excluir este produto</button>
      </div>
    </template>
  </LoadState>

  <AppDialog :open="deleting" title="Excluir este produto?" :error="deleteError" @close="deleting = false">
    <p>{{ withBrand(product.data.value) }} sai da lista, da venda e da contagem. As vendas e movimentações antigas continuam registradas. Para trazer de volta, filtre por Inativos em Produtos e marque Produto ativo.</p>
    <div class="dialog-footer">
      <button type="button" @click="deleting = false">Voltar</button>
      <button type="button" class="danger" :disabled="busy" @click="remove">Excluir o produto</button>
    </div>
  </AppDialog>

  <AppDialog :open="merging" title="Unir outro produto" :error="mergeError" @close="merging = false">
    <form @submit.prevent="merge">
      <p>O preço à vista do outro produto vira o preço da condição escolhida aqui. Ele sai de linha e o estoque e a contagem aberta passam para este.</p>
      <Autocomplete label="Produto que vai ser unido" path="/products" placeholder="SKU ou nome" @select="pickSource">
        <template #default="{ item }">{{ withBrand(item) }}<br /><small class="muted">{{ item.sku }} · {{ money(item.price) || 'sem preço' }}</small></template>
      </Autocomplete>
      <p v-if="source" class="muted">Escolhido: {{ withBrand(source) }} ({{ source.sku }}), {{ money(source.price) || 'sem preço' }}</p>
      <p v-if="fieldError(mergeError, 'product_id')" class="error" role="alert">{{ fieldError(mergeError, 'product_id') }}</p>
      <FormField v-slot="f" label="Vira a condição" :error="fieldError(mergeError, 'price_term')">
        <select :id="f.id" v-model="mergeTerm" :aria-invalid="f.invalid" :aria-describedby="f.describedby">
          <option value="" disabled>Escolha</option>
          <option v-for="t in otherTerms" :key="t.code" :value="t.code" :disabled="product.data.value?.prices?.[t.code] != null">
            {{ t.name }}{{ product.data.value?.prices?.[t.code] != null ? ' (já tem preço)' : '' }}
          </option>
        </select>
      </FormField>
      <div class="dialog-footer">
        <button type="button" @click="merging = false">Cancelar</button>
        <button type="submit" class="primary" :disabled="busy || !source || !mergeTerm">Unir produto</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.highlight {
  font-size: 1.3rem;
  font-weight: 700;
}
.missing-data {
  color: var(--yellow-text);
}
section {
  margin-bottom: var(--space-4);
}
.rare {
  justify-content: space-between;
  margin-top: var(--space-4);
}
@media (max-width: 700px) {
  .facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  /* Sem recuo: alinha com o título e a data cabe numa linha. */
  table[data-stack] tr {
    padding-inline: 0;
  }
}
</style>
