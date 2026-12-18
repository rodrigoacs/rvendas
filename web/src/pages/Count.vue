<script setup>
// Contagem cega no celular: lê o código, digita a quantidade, Enter, próximo.
// O estoque do sistema não aparece aqui para não influenciar quem conta.
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api/client.js';
import Autocomplete from '../components/Autocomplete.vue';
import BarcodeScanner from '../components/BarcodeScanner.vue';
import LoadState from '../components/LoadState.vue';
import { dateTime, quantity as qty } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { can } = useSession();
const inventory = useLoader(async () => {
  const open = (await api.get('/inventories?status=open')).items[0];
  return open ? api.get(`/inventories/${open.id}`) : null;
});

const section = ref(localStorage.getItem('rv_section') ?? '');
watch(section, (s) => localStorage.setItem('rv_section', s));

const code = ref('');
const product = ref(null);
const quantity = ref('');
const message = ref(null);
const busy = ref(false);
const codeInput = ref(null);
const quantityInput = ref(null);

const recent = computed(() => inventory.data.value?.items.slice(0, 10) ?? []);
const alreadyCounted = computed(() => inventory.data.value?.items.find((i) => i.product_id === product.value?.id));

async function focus(input) {
  await nextTick();
  input.value?.focus();
  input.value?.select();
}

function show(p) {
  product.value = p;
  quantity.value = '';
  message.value = null;
  focus(quantityInput);
}

async function findCode() {
  const c = code.value.trim();
  if (!c) return;
  busy.value = true;
  try {
    show(await api.get(`/products/code/${encodeURIComponent(c)}`));
  } catch (e) {
    product.value = null;
    message.value = { type: 'error', text: e.status === 404 ? `Código ${c} não encontrado. Confira ou busque pelo nome.` : e.message };
    focus(codeInput);
  } finally {
    busy.value = false;
  }
}

async function save() {
  if (!product.value || quantity.value === '') return;
  busy.value = true;
  try {
    await api.put(`/inventories/${inventory.data.value.id}/items/${product.value.id}`, {
      quantity: quantity.value,
      section: section.value || null,
    });
    message.value = { type: 'ok', text: `${product.value.name}: ${qty(Number(String(quantity.value).replace(',', '.')), product.value.unit)} contado.` };
    product.value = null;
    code.value = '';
    await inventory.reload();
    focus(codeInput);
  } catch (e) {
    message.value = { type: 'error', text: e.fields?.quantity ? `Quantidade: ${e.fields.quantity}` : e.message };
    focus(quantityInput);
  } finally {
    busy.value = false;
  }
}

function otherProduct() {
  product.value = null;
  code.value = '';
  focus(codeInput);
}

async function openInventory() {
  await api.post('/inventories', { description: `Contagem de ${new Date().toLocaleDateString('pt-BR')}` });
  await inventory.reload();
  focus(codeInput);
}

watch(() => inventory.data.value, (inv) => inv && !product.value && focus(codeInput), { once: true });
</script>

<template>
  <h1 class="visually-hidden">Contagem</h1>
  <LoadState :loading="inventory.loading.value && !inventory.data.value" :error="inventory.error.value" @retry="inventory.reload">
    <div v-if="!inventory.data.value" class="block">
      <h2>Nenhum inventário aberto</h2>
      <p>A contagem entra num inventário. Abra um para começar; as diferenças só mexem no estoque quando o admin fechar.</p>
      <button v-if="can('manage_inventory')" type="button" class="primary" @click="openInventory">Abrir inventário agora</button>
      <p v-else class="muted">Peça ao administrador para abrir o inventário.</p>
    </div>

    <template v-else>
      <div class="section-bar">
        <label for="section">Setor</label>
        <input id="section" v-model="section" placeholder="Ex.: Corredor 3, Pátio" autocomplete="off" />
      </div>

      <div v-if="message" class="notice" :class="message.type" role="status" aria-live="polite">{{ message.text }}</div>

      <form v-if="!product" class="block" @submit.prevent="findCode">
        <label for="code">Código de barras ou SKU</label>
        <div class="code-row">
          <input
            id="code"
            ref="codeInput"
            v-model="code"
            class="big"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            enterkeyhint="search"
          />
          <button type="submit" class="primary" :disabled="busy">Buscar</button>
        </div>
        <BarcodeScanner @detected="(c) => { code = c; findCode(); }" />
        <Autocomplete label="Sem código? Busque pelo nome" path="/products" @select="show">
          <template #default="{ item }">{{ item.name }} <span class="muted">{{ item.sku }}</span></template>
        </Autocomplete>
      </form>

      <form v-else class="block" @submit.prevent="save">
        <p class="product">{{ product.name }}</p>
        <p class="muted">SKU {{ product.sku }}<template v-if="product.ean"> · EAN {{ product.ean }}</template></p>
        <p v-if="alreadyCounted" class="notice warning">Já contado: {{ qty(alreadyCounted.counted, product.unit) }}<template v-if="alreadyCounted.section"> em {{ alreadyCounted.section }}</template>. Salvar substitui a contagem anterior.</p>
        <label for="quantity">Quantidade contada ({{ product.unit }})</label>
        <input id="quantity" ref="quantityInput" v-model="quantity" class="big" inputmode="decimal" autocomplete="off" enterkeyhint="done" />
        <div class="actions">
          <button type="button" @click="otherProduct">Outro produto</button>
          <button type="submit" class="primary" :disabled="busy || quantity === ''">Salvar contagem</button>
        </div>
      </form>

      <section>
        <h2>Últimos contados <span class="muted">({{ inventory.data.value.items.length }} no inventário nº {{ inventory.data.value.id }})</span></h2>
        <p v-if="!recent.length" class="muted">Nada contado ainda neste inventário.</p>
        <ul v-else class="recent">
          <li v-for="item in recent" :key="item.product_id">
            <span>{{ item.name }}<br /><small class="muted">{{ item.section || 'sem setor' }} · {{ dateTime(item.counted_at) }}</small></span>
            <strong class="num">{{ qty(item.counted, item.unit) }}</strong>
          </li>
        </ul>
      </section>
    </template>
  </LoadState>
</template>

<style scoped>
/* O setor fica preso no alto: quem conta muda de corredor e precisa ver onde está lançando. */
.section-bar {
  position: sticky;
  top: calc(var(--toolbar-height) + 1px);
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--bg);
  padding: var(--space-2) 0;
  margin-bottom: var(--space-2);
}
.section-bar label {
  margin: 0;
}
.big {
  font-size: 1.5rem;
  min-height: 56px;
  font-variant-numeric: tabular-nums;
}
.code-row {
  display: flex;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.code-row button {
  min-height: 56px;
}
.product {
  font-size: 1.25rem;
  font-weight: 700;
  margin: 0;
}
form .actions {
  margin-top: var(--space-3);
}
.recent {
  list-style: none;
  padding: 0;
  margin: 0;
  background: var(--surface);
  border-radius: var(--radius);
}
.recent li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-light);
}
.recent li:last-child {
  border-bottom: none;
}
</style>
