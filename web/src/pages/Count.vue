<script setup>
// Contagem cega no celular: lê o código, digita a quantidade, Enter, próximo.
// O estoque do sistema não aparece aqui para não influenciar quem conta.
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api/client.js';
import AppNotice from '../components/AppNotice.vue';
import Autocomplete from '../components/Autocomplete.vue';
import BarcodeScanner from '../components/BarcodeScanner.vue';
import LoadState from '../components/LoadState.vue';
import { dateTime, parseQuantityInput, quantity as qty } from '../composables/format.js';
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

// "2*12" vira 24: a conta aparece embaixo do campo antes de salvar.
const parsed = computed(() => parseQuantityInput(quantity.value));
const showsMath = computed(() => /[*x]/i.test(quantity.value) && !Number.isNaN(parsed.value));
const sectionCount = computed(() => (section.value ? inventory.data.value?.items.filter((i) => i.section === section.value).length ?? 0 : null));

// Progresso: produtos contados sobre os ativos do catálogo (o inventário conta a loja inteira).
const catalog = useLoader(() => api.get('/products?per_page=1'));
const counted = computed(() => inventory.data.value?.items.length ?? 0);
const activeTotal = computed(() => catalog.data.value?.counts.active ?? null);
const percent = computed(() => (activeTotal.value ? Math.min(100, (counted.value / activeTotal.value) * 100) : 0));
const int = new Intl.NumberFormat('pt-BR');
const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const recent = computed(() => inventory.data.value?.items.slice(0, 10) ?? []);
const alreadyCounted = computed(() => inventory.data.value?.items.find((i) => i.product_id === product.value?.id));

async function focus(input) {
  await nextTick();
  input.value?.inputRef.focus();
  input.value?.inputRef.select();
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
  if (Number.isNaN(parsed.value)) {
    message.value = { type: 'error', text: 'Quantidade: use um número, como 12, 1,5 ou 2*12.' };
    return focus(quantityInput);
  }
  busy.value = true;
  try {
    // Sem inventário aberto, a primeira contagem abre um (mesma permissão do botão de abrir).
    if (!inventory.data.value) await openInventory({ focusCode: false });
    await api.put(`/inventories/${inventory.data.value.id}/items/${product.value.id}`, {
      quantity: parsed.value,
      section: section.value || null,
    });
    message.value = { type: 'ok', text: `${product.value.name}: ${qty(parsed.value, product.value.unit)} contado.` };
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

// Câmera na ficha do produto: salva o que já foi digitado e abre o próximo código lido.
async function countAndRead(c) {
  if (quantity.value !== '') await save();
  code.value = c;
  await findCode();
}

function otherProduct() {
  product.value = null;
  code.value = '';
  focus(codeInput);
}

async function openInventory({ focusCode = true } = {}) {
  await api.post('/inventories', { description: `Contagem de ${new Date().toLocaleDateString('pt-BR')}` });
  await inventory.reload();
  if (focusCode) focus(codeInput);
}

const canCount = computed(() => !!inventory.data.value || can('manage_inventory'));
watch(() => inventory.loading.value, (loading) => !loading && canCount.value && !product.value && focus(codeInput));
</script>

<template>
  <header class="count-head">
    <h1>Contagem</h1>
    <span class="muted">{{ inventory.data.value ? `inventário nº ${inventory.data.value.id}` : 'a primeira leitura abre o inventário' }}</span>
  </header>
  <LoadState :loading="inventory.loading.value && !inventory.data.value" :error="inventory.error.value" @retry="inventory.reload">
    <div v-if="!canCount" class="block-box">
      <h2>Nenhum inventário aberto</h2>
      <p class="muted">Peça ao administrador para abrir o inventário.</p>
    </div>

    <div v-else class="count-grid">
      <div class="side">
        <section v-if="inventory.data.value" class="block-box progress-card" aria-label="Progresso do inventário">
          <p class="progress-line num">
            <strong>{{ int.format(counted) }}<template v-if="activeTotal"> de {{ int.format(activeTotal) }}</template> produtos</strong>
            <span v-if="activeTotal" class="muted">{{ pct.format(percent) }}%</span>
          </p>
          <div v-if="activeTotal" class="bar" role="progressbar" :aria-valuenow="Math.round(percent)" aria-valuemin="0" aria-valuemax="100" aria-label="Produtos contados"><span :style="{ width: `${percent}%` }"></span></div>
          <p class="muted small num">{{ sectionCount !== null ? `${sectionCount} contados em ${section}` : 'Escolha o setor para ver quanto já foi contado nele.' }}</p>
        </section>

        <div class="section-bar">
          <label for="section">Setor</label>
          <UInput id="section" v-model="section" placeholder="Ex.: Corredor 3, Pátio" autocomplete="off" />
        </div>

        <AppNotice v-if="message" :type="message.type" :role="message.type === 'error' ? 'alert' : 'status'">{{ message.text }}</AppNotice>

        <section v-if="inventory.data.value" class="block-box recent-card" aria-labelledby="recent-title">
          <h2 id="recent-title">Últimas contagens</h2>
          <p v-if="!recent.length" class="muted empty">Nada contado ainda neste inventário.</p>
          <ul v-else class="recent">
            <li v-for="item in recent" :key="item.product_id">
              <span>{{ item.name }}<br /><small class="muted">{{ item.section || 'sem setor' }} · {{ dateTime(item.counted_at) }}</small></span>
              <strong class="num">{{ qty(item.counted, item.unit) }}</strong>
            </li>
          </ul>
        </section>
      </div>

      <form v-if="!product" class="block-box find" @submit.prevent="findCode">
        <label for="code">Código de barras ou SKU</label>
        <div class="code-row">
          <UInput
            id="code"
            ref="codeInput"
            v-model="code"
            size="xl"
            class="big"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            enterkeyhint="search"
          />
          <BarcodeScanner compact @detected="(c) => { code = c; findCode(); }" />
          <UButton type="submit" :disabled="busy">Buscar</UButton>
        </div>
        <Autocomplete label="Sem código? Busque pelo nome" path="/products" @select="show">
          <template #default="{ item }">{{ item.name }} <span class="muted">{{ item.sku }}</span></template>
        </Autocomplete>
      </form>

      <!-- No celular, a ficha do produto fica presa embaixo, perto do polegar. -->
      <form v-else class="block-box counting" @submit.prevent="save">
        <p class="product-line"><strong class="product">{{ product.name }}</strong><span class="muted num">{{ product.sku }}</span></p>
        <AppNotice v-if="alreadyCounted" type="warning">Já contado: {{ qty(alreadyCounted.counted, product.unit) }}<template v-if="alreadyCounted.section"> em {{ alreadyCounted.section }}</template>. Salvar substitui a contagem anterior.</AppNotice>
        <label for="quantity" class="visually-hidden">Quantidade contada ({{ product.unit }})</label>
        <div class="qty-line">
          <UInput
            id="quantity"
            ref="quantityInput"
            v-model="quantity"
            size="xl"
            :ui="{ base: 'text-right' }"
            class="big"
            inputmode="decimal"
            autocomplete="off"
            enterkeyhint="done"
            :placeholder="`Quantidade em ${product.unit}`"
            :aria-describedby="showsMath ? 'quantity-math' : undefined"
          />
          <span v-if="showsMath" id="quantity-math" class="math num" aria-live="polite">= {{ qty(parsed, product.unit) }}</span>
        </div>
        <div class="thumb">
          <BarcodeScanner compact @detected="countAndRead" />
          <UButton type="submit" color="finish" variant="solid" :disabled="busy || quantity === ''">Contar e ler o próximo</UButton>
        </div>
        <p class="footnote muted">
          Salvo na hora. As diferenças só mexem no estoque quando o admin fechar o inventário.
          <UButton variant="link" @click="otherProduct">Outro produto</UButton>
        </p>
      </form>
    </div>
  </LoadState>
</template>

<style scoped>
.count-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 var(--space-2);
  margin-bottom: var(--space-3);
}
.count-head h1 {
  margin: 0;
}
/* Computador: progresso e últimas à esquerda, a ficha de contar à direita. Celular: uma coluna. */
.count-grid {
  display: grid;
  gap: var(--space-3);
  align-items: start;
}
@media (min-width: 900px) {
  .count-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .find,
  .counting {
    grid-column: 2;
    grid-row: 1;
    position: sticky;
    top: calc(var(--toolbar-height) + var(--space-3));
  }
}
.side > * {
  margin-bottom: var(--space-3);
}
.progress-line {
  display: flex;
  justify-content: space-between;
  margin: 0 0 var(--space-2);
}
.bar {
  height: 8px;
  border-radius: 4px;
  background: var(--hover);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--ok);
}
.small {
  font-size: 0.85rem;
  margin: var(--space-2) 0 0;
}
.section-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.section-bar label {
  margin: 0;
}
.recent-card {
  padding: 0;
  overflow: hidden;
}
.recent-card h2 {
  margin: 0;
  padding: var(--space-3) var(--space-3) var(--space-2);
  font-size: 0.9rem;
  font-weight: 400;
  color: var(--text-muted);
}
.empty {
  padding: 0 var(--space-3) var(--space-3);
  margin: 0;
}
.recent {
  list-style: none;
  padding: 0;
  margin: 0;
}
.recent li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--border-light);
}
.big {
  flex: 1;
  min-width: 0;
}
.code-row {
  display: flex;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.code-row button {
  min-height: 52px;
}
.product-line {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0 0 var(--space-2);
}
.product {
  font-size: 1.15rem;
}
.qty-line {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.math {
  font-weight: 600;
  white-space: nowrap;
}
.thumb {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.thumb button[type='submit'] {
  flex: 1;
  min-height: 52px; /* a altura do botão da câmera ao lado */
  font-size: 1.1rem;
  white-space: normal;
}
.footnote {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 var(--space-2);
  font-size: 0.8rem;
  margin: var(--space-2) 0 0;
}
.footnote .link {
  font-size: inherit;
  min-height: var(--target);
}
/* Celular: o campo de código vem primeiro; a ficha de contar fica presa no pé, acima das abas. */
@media (max-width: 899px) {
  .count-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    min-height: calc(100dvh - var(--toolbar-height) - var(--tabbar-height) - 6.5rem);
  }
  .find {
    order: -1;
  }
  .counting {
    position: sticky;
    bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom) + var(--space-2));
    z-index: 4;
    margin-top: auto;
    box-shadow: var(--shadow); /* folha sobre a lista, como na HIG */
  }
}
</style>
