<script setup>
import { ref } from 'vue';
import { api } from '../api/client.js';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { MOVEMENT_TYPES, dateTime, money, quantity as qty, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { isAdmin } = useSession();
const { id } = defineProps({ id: { type: String, required: true } });
const product = useLoader(() => api.get(`/products/${id}`));
const page = ref(1);
const movements = useLoader(() => api.get(`/stock/movements?product_id=${id}&per_page=20&page=${page.value}`), { watchSource: () => page.value });
</script>

<template>
  <LoadState :loading="product.loading.value && !product.data.value" :error="product.error.value" @retry="product.reload">
    <template v-if="product.data.value">
      <div class="page-header">
        <h2>{{ withBrand(product.data.value) }} <span v-if="!product.data.value.active" class="badge canceled">inativo</span></h2>
        <div class="actions">
          <RouterLink :to="{ name: 'stock', query: { product: id } }" class="button">Lançar entrada ou saída</RouterLink>
          <RouterLink v-if="isAdmin" :to="{ name: 'product-edit', params: { id } }" class="button primary">Editar produto</RouterLink>
        </div>
      </div>

      <section class="block">
        <dl class="facts">
          <div><dt>Estoque</dt><dd class="highlight num" :class="{ 'negative-value': product.data.value.stock < 0 }">{{ qty(product.data.value.stock, product.data.value.unit) }}</dd></div>
          <div><dt>Preço</dt><dd class="highlight num">{{ product.data.value.price === null ? 'sem preço' : money(product.data.value.price) }}</dd></div>
          <div v-if="isAdmin"><dt>Custo</dt><dd class="num">{{ money(product.data.value.cost) || 'sem custo' }}</dd></div>
          <div><dt>SKU</dt><dd>{{ product.data.value.sku }}</dd></div>
          <div><dt>Código de barras</dt><dd>{{ product.data.value.ean || 'não tem' }}</dd></div>
          <div v-if="product.data.value.legacy_code"><dt>Código no ERP antigo</dt><dd>{{ product.data.value.legacy_code }}</dd></div>
          <div><dt>Categoria</dt><dd>{{ product.data.value.category || 'sem categoria' }}</dd></div>
          <div v-if="product.data.value.brand"><dt>Marca</dt><dd>{{ product.data.value.brand }}</dd></div>
          <div v-if="product.data.value.ncm"><dt>NCM</dt><dd>{{ product.data.value.ncm }}</dd></div>
          <div><dt>Estoque mínimo</dt><dd>{{ product.data.value.min_stock == null ? 'Não definido' : qty(product.data.value.min_stock, product.data.value.unit) }}</dd></div>
          <div><dt>Reserva do balcão</dt><dd>{{ qty(product.data.value.counter_reserve, product.data.value.unit) }}</dd></div>
          <div>
            <dt>Venda online</dt>
            <dd>
              <template v-if="product.data.value.sell_online">Sim, disponível {{ qty(product.data.value.available_online, product.data.value.unit) }}</template>
              <template v-else>Não</template>
              <span v-if="product.data.value.missing_shipping_data" class="badge missing">falta dado de envio</span>
            </dd>
          </div>
        </dl>
      </section>

      <p v-if="isAdmin"><RouterLink :to="{ name: 'performance', query: { product_id: id, from: 'all' } }">Ver vendas deste produto no Desempenho</RouterLink></p>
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
    </template>
  </LoadState>
</template>

<style scoped>
.highlight {
  font-size: 1.3rem;
  font-weight: 700;
}
</style>
