<script setup>
// Campo que começa uma venda pelo produto (Nova venda e fim da venda): código lido entra direto,
// nome abre a venda com o produto para conferir. Enter com o campo vazio vira o evento `empty`.
import { ref } from 'vue';
import AppNotice from './AppNotice.vue';
import Autocomplete from './Autocomplete.vue';
import BarcodeScanner from './BarcodeScanner.vue';
import Kbd from './Kbd.vue';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import { useStartSale } from '../composables/useStartSale.js';

defineProps({
  label: { type: String, default: 'Produto' },
  placeholder: { type: String, default: 'Código ou nome do produto' },
  hint: String,
  big: Boolean,
  hideLabel: Boolean,
});
const emit = defineEmits(['empty']);
const { busy, error, startByCode, startWithProduct } = useStartSale();
const search = ref(null);

const onConfirm = (text) => (text ? startByCode(text) : emit('empty'));
function clear() {
  search.value?.clear();
  error.value = '';
}
defineExpose({ focus: () => search.value?.focus(), clear });
</script>

<template>
  <div :aria-busy="busy">
    <div class="line">
      <Autocomplete
        ref="search"
        :class="{ big }"
        :label="label"
        :hide-label="hideLabel"
        path="/products"
        :placeholder="placeholder"
        :hint="hint"
        autofocus
        @select="startWithProduct"
        @confirm="onConfirm"
      >
        <template #default="{ item }">
          <span class="suggestion">
            <span>
              {{ withBrand(item) }}<br />
              <small class="muted">{{ item.sku }} · estoque {{ qty(item.stock, item.unit) }}</small>
            </span>
            <strong class="num">{{ money(item.price) }}</strong>
          </span>
        </template>
        <template #end><Kbd action="product" /></template>
      </Autocomplete>
      <BarcodeScanner compact @detected="onConfirm" />
    </div>
    <!-- Dica com ação ao lado (Fazer orçamento): no lugar da dica simples do campo. -->
    <p v-if="$slots.hint" class="hint-row"><slot name="hint" /></p>
    <p v-if="busy" class="muted" role="status">Abrindo a venda...</p>
    <AppNotice v-if="error" type="error" role="alert">{{ error }}</AppNotice>
  </div>
</template>

<style scoped>
.line {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}
.line > :first-child {
  flex: 1;
  min-width: 0;
  margin: 0;
}
/* Na Nova venda o campo é o centro da tela: maior e com borda forte, para achar de longe no balcão. */
.big :deep(input) {
  min-height: 3.5rem;
  font-size: 1.2rem;
  border: 2px solid var(--text);
}
@media (hover: hover) {
  :deep(input[type='search']) {
    padding-right: 3.5rem; /* espaço do F2 dentro do campo */
  }
}
.hint-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0 var(--space-3);
  margin: var(--space-1) 0 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}
.hint-row .link {
  min-height: var(--target);
  font-size: inherit;
}
</style>
