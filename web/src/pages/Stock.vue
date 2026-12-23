<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/client.js';
import Autocomplete from '../components/Autocomplete.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { MOVEMENT_TYPES, shortDateTime, fieldError as e, quantity as qty } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const route = useRoute();
const { can } = useSession();
const product = ref(null);
if (route.query.product) api.get(`/products/${route.query.product}`).then((p) => (product.value = p)).catch(() => {});

const form = ref({ type: 'in', quantity: '', reason: '', force: false });
const error = ref(null);
const ok = ref('');
const recent = useLoader(() => api.get('/stock/movements?per_page=15'));
const needsReason = computed(() => form.value.type === 'adjustment' || form.value.force);

const { busy, guard } = useBusy();
const post = guard(async () => {
  error.value = null;
  ok.value = '';
  try {
    const { stock } = await api.post('/stock/movements', { product_id: product.value.id, ...form.value, reason: form.value.reason || null });
    ok.value = `${product.value.name}: estoque agora é ${qty(stock, product.value.unit)}.`;
    product.value = { ...product.value, stock };
    form.value = { ...form.value, quantity: '', reason: '', force: false };
    recent.reload();
  } catch (x) {
    error.value = x;
  }
});
</script>

<template>
  <h1>Entrada e saída</h1>

  <form class="block-box form" novalidate @submit.prevent="post">
    <p class="muted">Chegada de mercadoria, perda, quebra ou uso interno. Venda baixa o estoque sozinha; não lance aqui.</p>
    <p v-if="ok" class="notice ok" role="status">{{ ok }}</p>
    <p v-if="error && !error.fields" class="notice error" role="alert">{{ error.message }}</p>

    <div v-if="product" class="chosen">
      <p><strong>{{ product.name }}</strong><br /><span class="muted">{{ product.sku }} · estoque atual {{ qty(product.stock, product.unit) }}</span></p>
      <button type="button" class="link" @click="product = null">Trocar produto</button>
    </div>
    <Autocomplete v-else label="Produto" path="/products" placeholder="Nome, SKU ou código de barras" @select="(p) => ((product = p), (ok = ''))">
      <template #default="{ item }">{{ item.name }} <span class="muted">{{ item.sku }} · estoque {{ qty(item.stock, item.unit) }}</span></template>
    </Autocomplete>

    <fieldset class="types">
      <legend>Tipo</legend>
      <label class="check"><input v-model="form.type" type="radio" value="in" /> Entrada (chegou mercadoria)</label>
      <label class="check"><input v-model="form.type" type="radio" value="out" /> Saída (perda, quebra, uso)</label>
      <label v-if="can('stock_adjust')" class="check"><input v-model="form.type" type="radio" value="adjustment" /> Ajuste (corrige um lançamento errado)</label>
    </fieldset>

    <div class="grid">
      <FormField v-slot="f" :label="form.type === 'adjustment' ? 'Quantidade (negativa para diminuir)' : 'Quantidade'" :error="e(error, 'quantity')">
        <input :id="f.id" v-model="form.quantity" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <FormField v-slot="f" :label="needsReason ? 'Motivo' : 'Motivo (opcional)'" :error="e(error, 'reason')">
        <input :id="f.id" v-model="form.reason" :placeholder="form.type === 'in' ? 'Ex.: nota 1234 do fornecedor' : ''" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
    </div>
    <label v-if="can('stock_adjust') && form.type === 'out'" class="check"><input v-model="form.force" type="checkbox" /> Permitir estoque negativo (exige motivo)</label>
    <p v-if="e(error, 'product_id')" class="notice error">Escolha o produto.</p>
    <div class="action-bar">
      <button type="submit" class="primary" :disabled="busy || !product || form.quantity === ''">{{ busy ? 'Lançando...' : `Lançar ${MOVEMENT_TYPES[form.type].toLowerCase()}` }}</button>
    </div>
  </form>

  <h2>Últimos lançamentos da loja</h2>
  <LoadState
    :loading="recent.loading.value && !recent.data.value"
    :error="recent.error.value"
    :empty="recent.data.value?.total === 0"
    empty-message="Nenhuma movimentação ainda."
    @retry="recent.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Produto'">
        <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="right">Qtd.</th><th class="wide-only">Quem</th><th class="wide-only">Motivo</th></tr></thead>
        <tbody>
          <tr v-for="m in recent.data.value?.items" :key="m.id">
            <td>{{ shortDateTime(m.created_at) }}</td>
            <td><RouterLink :to="{ name: 'product', params: { id: m.product_id } }">{{ m.product }}</RouterLink></td>
            <td>{{ MOVEMENT_TYPES[m.type] }}</td>
            <td class="right" :class="{ 'negative-value': m.quantity < 0 }">{{ m.quantity > 0 ? '+' : '' }}{{ qty(m.quantity) }}</td>
            <td class="wide-only cell-name" :title="m.user">{{ m.user }}</td>
            <td class="wide-only">{{ m.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>
</template>

<style scoped>
.form {
  max-width: 56rem;
}
.chosen {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  background: var(--bg);
  border-radius: var(--radius);
}
.chosen p {
  margin: 0;
}
.types {
  border: none;
  padding: 0;
  margin: 0 0 var(--space-3);
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-4);
}
.types legend {
  font-weight: 600;
  margin-bottom: var(--space-1);
}
</style>
