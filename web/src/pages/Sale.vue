<script setup>
// Venda no balcão. Toda mudança vai para a API, que recalcula e devolve o pedido inteiro:
// a tela nunca calcula total por conta própria, só o troco e o quanto falta pagar.
import { computed, nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AddressFields from '../components/AddressFields.vue';
import AppDialog from '../components/AppDialog.vue';
import Autocomplete from '../components/Autocomplete.vue';
import BarcodeScanner from '../components/BarcodeScanner.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { addressFilled, addressLine, emptyAddress } from '../composables/address.js';
import { decimal, document, fieldError, money, parseNumber, quantity as qty, itemCode, withBrand } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const route = useRoute();
const router = useRouter();
const { can } = useSession();
const id = route.params.id;

const order = useLoader(() => api.get(`/orders/${id}`));
// Formas e condições ligadas na loja da venda (o admin pode abrir venda de outra loja).
const branchQuery = () => (order.data.value ? `?branch_id=${order.data.value.branch_id}` : '');
const branchSettings = (path) => async () => (order.data.value ? (await api.get(`${path}${branchQuery()}`)).filter((x) => x.active) : []);
const methods = useLoader(branchSettings('/payment-methods'), { watchSource: () => order.data.value?.branch_id });
// Condição restrita (como "Valor autorizado") só aparece para quem pode usá-la.
const terms = useLoader(
  async () => (await branchSettings('/price-terms')()).filter((t) => !t.admin_only || can('discount_over_limit')),
  { watchSource: () => order.data.value?.branch_id },
);

const STATUS_LABELS = { completed: 'finalizada', canceled: 'cancelada' };
const notice = ref(null);
// Pedidos à API em andamento: o total ainda vai mudar, então a tela avisa e não deixa finalizar.
const pending = ref(0);

// `errorAt` diz onde o erro aparece (perto do campo ou do botão); sem ele, vai para o topo.
async function run(fn, { errorAt, input } = {}) {
  notice.value = null;
  removed.value = null;
  pending.value++;
  try {
    order.data.value = await fn();
    return true;
  } catch (e) {
    notice.value = { type: 'error', text: e.fields ? Object.values(e.fields).join(' ') : e.message, error: e, errorAt, input };
    return false;
  } finally {
    pending.value--;
  }
}
// Erro de um campo que salva sozinho: o do próprio campo ou, sem erro por campo, a mensagem geral.
function errorIn(where, field) {
  const n = notice.value;
  if (n?.errorAt === where) return n.error?.fields ? n.error.fields[field] : n.text;
}
// O texto recusado continua no campo, para corrigir em vez de digitar de novo.
const draft = (where) => (notice.value?.errorAt === where ? notice.value.input : undefined);
const completeError = computed(() => (notice.value?.errorAt === 'complete' ? notice.value.error : null));
// Erros de finalizar que não são de um campo de pagamento (ex.: falta de estoque, que vem por SKU),
// com o nome do produto: só "Há 0, o pedido tem 2" não diz qual item.
const completeProblems = computed(() =>
  Object.entries(completeError.value?.fields ?? {})
    .filter(([key]) => !key.startsWith('payments.'))
    .map(([key, text]) => {
      const item = order.data.value?.items.find((i) => i.sku === key);
      return item ? `${withBrand(item)}: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
    }),
);

// ---------- Produto: escolher (busca ou leitor), marca e condição, depois adicionar ----------
const productSearch = ref(null);
const selected = ref(null);
const brands = ref([]); // o mesmo produto (mesmo nome) em todas as marcas
const term = ref('cash'); // a condição fica escolhida para os próximos itens: a venda costuma sair toda nela
const newQuantity = ref('1');
let lookup = null; // busca por código em andamento: o Enter seguinte espera por ela

// Sem preço próprio na condição, vale o à vista (a API faz a mesma conta).
const priceFor = (product, code) => product.prices?.[code] ?? product.price;
const selectedPrice = computed(() => selected.value && priceFor(selected.value, term.value));
// Opção do dropdown com o preço; sem preço próprio a condição usa o à vista, e a opção diz isso.
function termOption(product, code) {
  const name = terms.data.value.find((t) => t.code === code).name;
  const price = priceFor(product, code);
  if (price == null) return `${name} (sem preço)`;
  const same = code !== 'cash' && product.prices?.[code] == null;
  return `${name} (${money(price)}${same ? ', igual ao à vista' : ''})`;
}
// Duas linhas com a mesma marca (ou sem marca) só se distinguem pelo código.
const brandLabel = (p) => {
  const label = p.brand ?? 'Sem marca';
  return brands.value.filter((b) => b.brand === p.brand).length > 1 ? `${label} (${p.sku})` : label;
};

function showError(e) {
  notice.value = { type: 'error', text: e.message };
}

// A busca não traz os preços por condição: o detalhe traz. As marcas vêm dos produtos de mesmo nome.
async function select(product) {
  notice.value = null;
  newQuantity.value = '1';
  try {
    const [full, same] = await Promise.all([
      product.prices ? product : api.get(`/products/${product.id}`),
      api.get(`/products?name=${encodeURIComponent(product.name)}&per_page=50`),
    ]);
    selected.value = full;
    brands.value = same.items;
  } catch (e) {
    showError(e);
  }
}

async function pickBrand(productId) {
  try {
    selected.value = await api.get(`/products/${productId}`);
  } catch (e) {
    showError(e);
  }
}

async function findByCode(code) {
  try {
    await select(await api.get(`/products/code/${encodeURIComponent(code)}`));
  } catch (e) {
    notice.value = { type: 'error', text: e.status === 404 ? `Nenhum produto com o código ${code}. Confira o código ou digite parte do nome.` : e.message };
  }
}

// Enter sem sugestão escolhida: com texto, é um código (leitor ou digitado) e só seleciona;
// com o campo vazio, adiciona o produto que já está selecionado.
async function onConfirm(text) {
  if (text) {
    lookup = findByCode(text);
    await lookup;
    lookup = null;
  } else {
    await lookup;
    await addSelected();
  }
  productSearch.value?.focus();
}

async function addSelected() {
  if (!selected.value || selectedPrice.value == null) return;
  const body = { product_id: selected.value.id, price_term: term.value, quantity: newQuantity.value || 1 };
  const ok = await run(() => api.post(`/orders/${id}/items`, body));
  if (ok) {
    selected.value = null;
    newQuantity.value = '1';
  }
  await nextTick();
  productSearch.value?.focus();
}

const changeItem = (item, field, value) =>
  run(() => api.patch(`/orders/${id}/items/${item.id}`, { [field]: value }), { errorAt: `item-${item.id}-${field}`, input: value });
// O botão some com a linha: o foco volta ao campo de produto para o leitor continuar funcionando.
// Remover é na hora, sem "tem certeza?": o aviso oferece Desfazer, que põe o item de volta com a
// mesma condição, quantidade e desconto.
const removed = ref(null);
async function removeItem(item) {
  if (await run(() => api.delete(`/orders/${id}/items/${item.id}`))) removed.value = item;
  productSearch.value?.focus();
}
async function undoRemove() {
  const item = removed.value;
  removed.value = null;
  const body = { product_id: item.product_id, price_term: item.price_term, quantity: item.quantity };
  if (!(await run(() => api.post(`/orders/${id}/items`, body)))) return;
  const back = order.data.value.items.find((i) => i.product_id === item.product_id && i.price_term === item.price_term);
  if (Number(item.discount) > 0 && back) await changeItem(back, 'discount', item.discount);
}
const changeOrder = (body, errorAt) => run(() => api.patch(`/orders/${id}`, body), { errorAt, input: errorAt && body[errorAt] });

// ---------- Cliente ----------
const registerOpen = ref(false);
const blankCustomer = () => ({ type: 'PF', name: '', document: '', mobile: '' });
const newCustomer = ref(blankCustomer());
const newAddress = ref(emptyAddress());
const customerError = ref(null);

async function registerCustomer() {
  customerError.value = null;
  try {
    const body = { ...newCustomer.value, ...(addressFilled(newAddress.value) && { addresses: [newAddress.value] }) };
    const customer = await api.post('/customers', body);
    await changeOrder({ customer_id: customer.id });
    registerOpen.value = false;
    newCustomer.value = blankCustomer();
    newAddress.value = emptyAddress();
  } catch (e) {
    customerError.value = e;
  }
}

// ---------- Pagamento ----------
const payments = ref([]);
const total = computed(() => order.data.value?.total ?? 0);
const hasItems = computed(() => order.data.value?.items.length > 0);
const paid = computed(() => payments.value.reduce((t, p) => t + Math.round((parseNumber(p.amount) || 0) * 100), 0) / 100);
const remaining = computed(() => Math.round((total.value - paid.value) * 100) / 100);
const change = (p) => {
  const r = parseNumber(p.amount_received) - parseNumber(p.amount);
  return Number.isFinite(r) && r > 0 ? r : 0;
};
const methodName = (code) => methods.data.value?.find((m) => m.code === code)?.name ?? code;

const receivedInput = ref(null);
const completeButton = ref(null);

// Um toque por forma: lança o que falta pagar nela. Dinheiro já leva o foco para o valor recebido.
async function receive(method) {
  payments.value.push({ method, amount: remaining.value.toFixed(2).replace('.', ','), amount_received: '' });
  await nextTick();
  if (method === 'cash') receivedInput.value?.focus();
  else completeButton.value?.focus();
}

const forceOpen = ref(false);
const forceReason = ref('');
const completing = ref(false);

async function complete({ force = false } = {}) {
  completing.value = true;
  const body = {
    payments: payments.value.map((p) => ({ method: p.method, amount: p.amount, ...(p.method === 'cash' && p.amount_received ? { amount_received: p.amount_received } : {}) })),
    ...(force && { force: true, reason: forceReason.value }),
  };
  const ok = await run(() => api.post(`/orders/${id}/complete`, body), { errorAt: 'complete' });
  completing.value = false;
  if (ok) router.push({ name: 'order', params: { id }, query: { completed: 1 } });
  else forceOpen.value = false;
}

const outOfStock = computed(() => notice.value?.errorAt === 'complete' && notice.value.error?.status === 409);

const cancelOpen = ref(false);
async function cancel() {
  if (await run(() => api.post(`/orders/${id}/cancel`, {}))) router.push({ name: 'sale' });
}
</script>

<template>
  <RouterLink :to="{ name: 'sale' }" class="back">Vendas em aberto</RouterLink>
  <LoadState :loading="order.loading.value && !order.data.value" :error="!order.data.value ? order.error.value : null" @retry="order.reload">
    <template v-if="order.data.value">
      <div class="page-header">
        <h1>Venda nº {{ order.data.value.number }}</h1>
        <RouterLink v-if="order.data.value.status === 'open'" :to="{ name: 'receipt', params: { id } }" class="button" target="_blank">Imprimir orçamento</RouterLink>
      </div>

      <div v-if="order.data.value.status !== 'open'" class="notice warning">
        Esta venda está {{ STATUS_LABELS[order.data.value.status] }} e não pode mais mudar.
        <RouterLink :to="{ name: 'order', params: { id } }">Ver a venda</RouterLink>
      </div>

      <template v-else>
        <div v-if="notice && !notice.errorAt" class="notice" :class="notice.type" role="alert">{{ notice.text }}</div>
        <div v-if="removed" class="notice undo" role="status">
          <span>{{ withBrand(removed) }} saiu da venda.</span>
          <button type="button" @click="undoRemove">Desfazer</button>
        </div>

        <div class="columns">
          <div class="main">
            <!-- Entrada de produto: busca ou leitor escolhe; Adicionar (ou Enter de novo) põe na venda. -->
            <section class="block entry" aria-labelledby="entry-title">
              <h2 id="entry-title" class="visually-hidden">Adicionar produto</h2>
              <Autocomplete
                ref="productSearch"
                label="Produto"
                path="/products"
                placeholder="Código de barras, SKU ou nome"
                hint="Leia o código ou escolha na lista. Confira o produto abaixo e toque em Adicionar (ou Enter de novo)."
                autofocus
                @select="select"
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
              </Autocomplete>
              <BarcodeScanner @detected="findByCode" />

              <form v-if="selected" class="selected" aria-label="Produto escolhido" @submit.prevent="addSelected">
                <div class="selected-info" aria-live="polite">
                  <strong class="selected-name">{{ withBrand(selected) }}</strong>
                  <span class="muted num">
                    {{ selected.sku }} · {{ selectedPrice == null ? 'sem preço nesta condição' : `${money(selectedPrice)} / ${selected.unit}` }}
                  </span>
                  <span class="num" :class="{ 'negative-value': selected.stock <= 0 }">
                    Estoque: {{ qty(selected.stock, selected.unit) }}{{ selected.stock <= 0 ? ' (sem estoque no sistema)' : '' }}
                  </span>
                </div>
                <div class="add-row">
                  <div v-if="brands.length > 1" class="field brand">
                    <label for="new-brand">Marca</label>
                    <select id="new-brand" :value="selected.id" @change="pickBrand($event.target.value)">
                      <option v-for="p in brands" :key="p.id" :value="p.id">{{ brandLabel(p) }}</option>
                    </select>
                  </div>
                  <div class="field term">
                    <label for="new-term">Condição</label>
                    <select id="new-term" v-model="term">
                      <option v-for="t in terms.data.value" :key="t.code" :value="t.code" :disabled="priceFor(selected, t.code) == null">
                        {{ termOption(selected, t.code) }}
                      </option>
                    </select>
                  </div>
                  <div class="field qty">
                    <label for="new-qty">Qtd. ({{ selected.unit }})</label>
                    <input id="new-qty" v-model="newQuantity" class="num" inputmode="decimal" autocomplete="off" enterkeyhint="done" />
                  </div>
                  <button type="submit" class="tinted add" :disabled="selectedPrice == null">Adicionar</button>
                  <button type="button" class="link" @click="(selected = null), productSearch?.focus()">Limpar</button>
                </div>
              </form>
            </section>

            <!-- Itens da venda -->
            <section aria-labelledby="items-title">
              <h2 id="items-title" class="items-title">
                Itens <span v-if="hasItems" class="muted">{{ order.data.value.items.length }}</span>
              </h2>
              <div v-if="!hasItems" class="block empty muted">
                Nenhum produto ainda. Leia o código de barras ou digite o nome no campo Produto.
              </div>
              <div v-else class="table-scroll">
                <table class="items">
                  <thead>
                    <tr><th>Produto</th><th>Qtd.</th><th class="wide-only">Desconto (R$)</th><th class="right">Total</th><th><span class="visually-hidden">Remover</span></th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="item in order.data.value.items" :key="item.id">
                      <td>
                        {{ withBrand(item) }}<br />
                        <span class="price-line muted num">
                          {{ itemCode(item) }} ·
                          <template v-if="!can('change_price')">{{ money(item.unit_price) }}</template>
                          <template v-else>R$</template>
                          <input
                            v-if="can('change_price')"
                            class="price"
                            :value="draft(`item-${item.id}-unit_price`) ?? decimal(item.unit_price)"
                            inputmode="decimal" enterkeyhint="done"
                            :aria-label="`Preço de ${item.name} por ${item.unit}`"
                            :aria-invalid="errorIn(`item-${item.id}-unit_price`, 'unit_price') ? 'true' : undefined"
                            :aria-describedby="errorIn(`item-${item.id}-unit_price`, 'unit_price') ? `error-${item.id}-unit_price` : undefined"
                            @change="changeItem(item, 'unit_price', $event.target.value)"
                          />
                          / {{ item.unit }}
                          <template v-if="Number(item.list_price) !== Number(item.unit_price)"> · tabela {{ money(item.list_price) }}</template>
                        </span>
                        <p v-if="errorIn(`item-${item.id}-unit_price`, 'unit_price')" :id="`error-${item.id}-unit_price`" class="cell-error" role="alert">
                          {{ errorIn(`item-${item.id}-unit_price`, 'unit_price') }}
                        </p>
                      </td>
                      <td>
                        <input
                          class="short"
                          :value="draft(`item-${item.id}-quantity`) ?? item.quantity"
                          inputmode="decimal" enterkeyhint="done"
                          :aria-label="`Quantidade de ${item.name} (${item.unit})`"
                          :aria-invalid="errorIn(`item-${item.id}-quantity`, 'quantity') ? 'true' : undefined"
                          :aria-describedby="errorIn(`item-${item.id}-quantity`, 'quantity') ? `error-${item.id}-quantity` : undefined"
                          @change="changeItem(item, 'quantity', $event.target.value)"
                        />
                        <p v-if="errorIn(`item-${item.id}-quantity`, 'quantity')" :id="`error-${item.id}-quantity`" class="cell-error" role="alert">
                          {{ errorIn(`item-${item.id}-quantity`, 'quantity') }}
                        </p>
                      </td>
                      <td class="wide-only">
                        <input
                          class="short"
                          :value="draft(`item-${item.id}-discount`) ?? (item.discount || '')"
                          inputmode="decimal" enterkeyhint="done"
                          placeholder="0,00"
                          :aria-label="`Desconto em reais de ${item.name}`"
                          :aria-invalid="errorIn(`item-${item.id}-discount`, 'discount') ? 'true' : undefined"
                          :aria-describedby="errorIn(`item-${item.id}-discount`, 'discount') ? `error-${item.id}-discount` : undefined"
                          @change="changeItem(item, 'discount', $event.target.value || 0)"
                        />
                        <p v-if="errorIn(`item-${item.id}-discount`, 'discount')" :id="`error-${item.id}-discount`" class="cell-error" role="alert">
                          {{ errorIn(`item-${item.id}-discount`, 'discount') }}
                        </p>
                      </td>
                      <td class="right"><strong>{{ money(item.total) }}</strong></td>
                      <td><button type="button" class="link destructive" :aria-label="`Remover ${item.name}`" @click="removeItem(item)">Remover</button></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <details class="block notes" :open="!!order.data.value.notes">
              <summary>Observações para a notinha</summary>
              <FormField v-slot="f" label="Observações" :error="errorIn('notes', 'notes')">
                <textarea :id="f.id" :value="draft('notes') ?? order.data.value.notes ?? ''" :aria-invalid="f.invalid" :aria-describedby="f.describedby" @change="changeOrder({ notes: $event.target.value }, 'notes')" />
              </FormField>
            </details>
          </div>

          <aside class="summary" aria-label="Total e pagamento">
            <!-- Total e pagamento: o foco da tela. -->
            <section id="billing" class="block billing">
              <div class="price-tag">
                <p class="total-label">Total <span v-if="pending" class="saving" role="status">atualizando...</span></p>
                <p class="total-big num" aria-live="polite" :aria-busy="pending > 0">{{ money(total) }}</p>
              </div>
              <dl class="values">
                <dt>Subtotal</dt><dd>{{ money(order.data.value.subtotal) }}</dd>
                <dt><label for="order-discount">Desconto na venda (R$)</label></dt>
                <dd>
                  <input
                    id="order-discount"
                    class="short"
                    :value="draft('discount') ?? (Number(order.data.value.discount) ? decimal(order.data.value.discount) : '')"
                    inputmode="decimal" enterkeyhint="done"
                    placeholder="0,00"
                    :aria-invalid="errorIn('discount', 'discount') ? 'true' : undefined"
                    :aria-describedby="errorIn('discount', 'discount') ? 'order-discount-error' : undefined"
                    @change="changeOrder({ discount: $event.target.value || 0 }, 'discount')"
                  />
                </dd>
                <dt><label for="order-delivery-fee">Taxa de entrega (R$)</label></dt>
                <dd>
                  <input
                    id="order-delivery-fee"
                    class="short"
                    :value="draft('delivery_fee') ?? (Number(order.data.value.delivery_fee) ? decimal(order.data.value.delivery_fee) : '')"
                    inputmode="decimal" enterkeyhint="done"
                    placeholder="0,00"
                    :aria-invalid="errorIn('delivery_fee', 'delivery_fee') ? 'true' : undefined"
                    :aria-describedby="errorIn('delivery_fee', 'delivery_fee') ? 'order-delivery-fee-error' : undefined"
                    @change="changeOrder({ delivery_fee: $event.target.value || 0 }, 'delivery_fee')"
                  />
                </dd>
              </dl>
              <p v-if="errorIn('discount', 'discount')" id="order-discount-error" class="cell-error" role="alert">{{ errorIn('discount', 'discount') }}</p>
              <p v-if="errorIn('delivery_fee', 'delivery_fee')" id="order-delivery-fee-error" class="cell-error" role="alert">{{ errorIn('delivery_fee', 'delivery_fee') }}</p>

              <h2 class="payment-title">Pagamento</h2>
              <ul v-if="payments.length" class="payments">
                <li v-for="(p, i) in payments" :key="i">
                  <div class="payment-row">
                    <strong>{{ methodName(p.method) }}</strong>
                    <button type="button" class="link destructive" :aria-label="`Remover pagamento em ${methodName(p.method)}`" @click="payments.splice(i, 1)">Remover</button>
                  </div>
                  <div class="grid">
                    <FormField v-slot="f" label="Valor (R$)" :error="fieldError(completeError, `payments.${i}.amount`)">
                      <input :id="f.id" v-model="p.amount" class="num" inputmode="decimal" enterkeyhint="done" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
                    </FormField>
                    <FormField
                      v-if="p.method === 'cash'"
                      v-slot="f"
                      label="Recebido (R$)"
                      :error="fieldError(completeError, `payments.${i}.amount_received`)"
                      :hint="change(p) ? `Troco: ${money(change(p))}` : undefined"
                    >
                      <input :id="f.id" :ref="(el) => el && (receivedInput = el)" v-model="p.amount_received" class="num" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
                    </FormField>
                  </div>
                </li>
              </ul>

              <p v-if="payments.length" class="status num" :class="{ 'negative-value': remaining < 0, done: remaining === 0 }" aria-live="polite">
                {{ remaining > 0 ? `Falta receber ${money(remaining)}` : remaining < 0 ? `Pagamentos passam do total em ${money(-remaining)}` : 'Pagamento completo' }}
              </p>

              <div v-if="remaining > 0 || !payments.length" class="methods" role="group" :aria-label="payments.length ? 'Receber o restante em' : 'Receber em'">
                <p class="muted methods-label">{{ payments.length ? 'Receber o restante em' : 'Receber em' }}</p>
                <button v-for="m in methods.data.value" :key="m.code" type="button" :disabled="!hasItems" @click="receive(m.code)">
                  {{ m.name }}
                </button>
              </div>

              <!-- O erro de finalizar fica junto do botão: no topo, quem está no fim da tela não o veria. -->
              <div v-if="completeError" class="notice error complete-error" role="alert">
                <p>{{ completeError.message }}</p>
                <ul v-if="completeProblems.length">
                  <li v-for="text in completeProblems" :key="text">{{ text }}</li>
                </ul>
              </div>
              <button
                ref="completeButton"
                type="button"
                class="primary full complete"
                :disabled="completing || pending > 0 || !hasItems || remaining !== 0 || !payments.length"
                @click="complete()"
              >
                {{ completing ? 'Finalizando...' : pending ? 'Atualizando o total...' : `Finalizar venda · ${money(total)}` }}
              </button>
              <button v-if="outOfStock && can('sell_without_stock')" type="button" class="danger full force" @click="forceOpen = true">Vender mesmo sem estoque</button>
            </section>

            <!-- Cliente: consumidor final por padrão, então fica discreto. -->
            <section class="block customer" aria-labelledby="customer-title">
              <h2 id="customer-title">Cliente</h2>
              <template v-if="order.data.value.customer">
                <p>
                  <strong>{{ order.data.value.customer.name }}</strong><br />
                  <span v-if="order.data.value.customer.address">{{ addressLine(order.data.value.customer.address) }}</span>
                  <span v-else class="muted">Sem endereço cadastrado.</span>
                  <template v-if="order.data.value.customer.document"><br /><small class="muted num">{{ document(order.data.value.customer.document) }}</small></template>
                </p>
                <button type="button" class="link" @click="changeOrder({ customer_id: null })">Trocar para consumidor final</button>
              </template>
              <template v-else>
                <p class="muted">Consumidor final. Escolha um cliente só se a venda precisar de nome na notinha.</p>
                <Autocomplete label="Buscar cliente" path="/customers" placeholder="Nome, CPF/CNPJ ou telefone" @select="(c) => changeOrder({ customer_id: c.id })">
                  <template #default="{ item }">
                    {{ item.name }}<br /><small class="muted">{{ addressLine(item.address) || 'sem endereço' }}</small>
                  </template>
                </Autocomplete>
                <button type="button" class="link" @click="registerOpen = true">Cliente novo? Cadastrar</button>
              </template>
            </section>

            <button type="button" class="danger quiet" @click="cancelOpen = true">Cancelar esta venda</button>
          </aside>
        </div>

        <!-- Celular: o total fica sempre à vista e leva ao pagamento, que fica no fim da tela. -->
        <div v-if="hasItems" class="mobile-total">
          <span class="num"><span class="muted">{{ pending ? 'Atualizando' : 'Total' }}</span> <strong>{{ money(total) }}</strong></span>
          <a href="#billing" class="button primary">Receber</a>
        </div>
      </template>

      <AppDialog :open="registerOpen" title="Cadastrar cliente" @close="registerOpen = false">
        <form @submit.prevent="registerCustomer">
          <p v-if="customerError && !customerError.fields" class="notice error" role="alert">{{ customerError.message }}</p>
          <FormField v-slot="f" label="Tipo">
            <select :id="f.id" v-model="newCustomer.type">
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </select>
          </FormField>
          <FormField v-slot="f" label="Nome" :error="fieldError(customerError, 'name')">
            <input :id="f.id" v-model="newCustomer.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="grid">
            <FormField v-slot="f" :label="newCustomer.type === 'PF' ? 'CPF (opcional)' : 'CNPJ'" :error="fieldError(customerError, 'document')">
              <input :id="f.id" v-model="newCustomer.document" inputmode="text" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Celular" :error="fieldError(customerError, 'mobile')">
              <input :id="f.id" v-model="newCustomer.mobile" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <fieldset class="address">
            <legend>Endereço</legend>
            <p class="muted address-hint">Para entrega e para a notinha. Se preencher, informe ao menos rua, cidade e UF.</p>
            <AddressFields :address="newAddress" :error="customerError" error-prefix="addresses.0." />
          </fieldset>
          <div class="dialog-footer">
            <button type="button" @click="registerOpen = false">Cancelar</button>
            <button type="submit" class="primary">Cadastrar e usar na venda</button>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="forceOpen" title="Vender sem estoque" @close="forceOpen = false">
        <form @submit.prevent="complete({ force: true })">
          <p>O estoque desses itens vai ficar negativo. Diga o motivo, ele fica registrado na movimentação.</p>
          <FormField v-slot="f" label="Motivo">
            <input :id="f.id" v-model="forceReason" required />
          </FormField>
          <div class="dialog-footer">
            <button type="button" @click="forceOpen = false">Voltar</button>
            <button type="submit" class="danger" :disabled="!forceReason.trim()">Finalizar sem estoque</button>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="cancelOpen" title="Cancelar esta venda?" @close="cancelOpen = false">
        <p>A venda nº {{ order.data.value.number }} ainda não foi finalizada, então o estoque não muda.</p>
        <div class="dialog-footer">
          <button type="button" @click="cancelOpen = false">Voltar</button>
          <button type="button" class="danger" @click="cancel">Cancelar a venda</button>
        </div>
      </AppDialog>
    </template>
  </LoadState>
</template>

<style scoped>
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr); /* a tabela rola dentro, sem alargar a coluna */
  gap: var(--space-3);
}
/* Desktop: itens à esquerda, total e pagamento presos à direita enquanto a lista cresce. */
@media (min-width: 1100px) {
  .columns {
    grid-template-columns: minmax(0, 1fr) 24rem;
    align-items: start;
  }
  .summary {
    position: sticky;
    top: calc(var(--toolbar-height) + var(--space-3));
  }
}

/* Entrada: campo grande porque é o mais usado. */
.entry > :deep(.field) {
  margin: 0;
}
.entry :deep(input[type='search']) {
  font-size: 1.25rem;
  min-height: 52px;
}
.suggestion {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  align-items: center;
}

/* Produto escolhido: confere nome, preço e estoque antes de pôr na venda. */
.selected {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border-light);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: flex-end;
  justify-content: space-between;
}
.selected-info {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  flex: 1 1 16rem;
}
.selected-name {
  font-size: 1.15rem;
  overflow-wrap: anywhere;
}
.add-row {
  display: flex;
  flex-wrap: wrap;
  flex: 1 1 34rem;
  justify-content: flex-end;
  gap: var(--space-2);
  align-items: flex-end;
}
.add-row .field {
  margin: 0;
}
/* Marca e condição crescem; no celular cada uma ocupa a linha inteira. */
.add-row .brand {
  flex: 1 1 9rem;
}
.add-row .term {
  flex: 1 1 14rem;
}
.add-row select {
  min-height: 52px;
  font-size: 1.1rem;
  width: 100%;
}
.add-row .qty {
  flex: 0 0 6rem;
}
.add-row .qty input {
  min-height: 52px;
  font-size: 1.25rem;
  text-align: right;
}
/* Botão tingido (HIG): destaca a ação da entrada sem competir com o Finalizar, que é o preenchido. */
.tinted {
  background: var(--tint-light);
  border-color: var(--tint);
  color: var(--on-tint-light);
}
.tinted:hover {
  background: var(--surface);
}
/* Ocupa o resto da linha da quantidade: sem vão à esquerda quando os campos quebram linha. */
.add {
  flex: 1 0 8rem;
  min-height: 52px;
  font-size: 1.1rem;
  padding: 0 var(--space-4);
}
.add-row .link {
  min-height: 52px;
}

.items-title {
  margin: var(--space-4) 0 var(--space-2);
}
.empty {
  text-align: center;
  padding: var(--space-5) var(--space-3);
}
.short {
  width: 5rem;
  text-align: right;
}
/* O nome do produto fica com o espaço que sobra; as outras colunas, só com o que precisam. */
.items td:first-child {
  width: 100%;
}
@media (min-width: 701px) {
  .items th:not(:first-child),
  .items td:not(:first-child) {
    padding-left: var(--space-2);
    padding-right: var(--space-2);
  }
}
/* Celular: cada item vira duas linhas, nome em cima e quantidade, total e Remover embaixo. */
@media (max-width: 700px) {
  .items thead {
    display: none;
  }
  .items tbody tr {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--border-light);
  }
  .items tbody tr:last-child {
    border-bottom: none;
  }
  .items td {
    display: block;
    height: auto;
    padding: 0;
    border: none;
  }
  .items td:first-child {
    grid-column: 1 / -1;
    width: auto;
  }
  .items td.wide-only {
    display: none;
  }
}

.price-line {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  font-size: 0.875em;
}
.items input.price {
  width: 6.5em;
  text-align: right;
}

.notes summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--tint);
  min-height: var(--target);
  display: flex;
  align-items: center;
}
.notes[open] summary {
  margin-bottom: var(--space-2);
}
.notes .field {
  margin: 0;
}

/* Total: o maior texto da tela, em preto e negrito, para o operador e o cliente lerem de longe.
   Como no resumo de compra da Apple, o tamanho destaca, não a cor. */
.price-tag {
  margin-bottom: var(--space-3);
}
.total-label {
  margin: 0;
  font-weight: 600;
  color: var(--text-muted);
}
.total-big {
  font-size: 3rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.05;
  margin: 0;
}
.billing .values {
  margin-bottom: var(--space-3);
}
.billing .values dt label {
  font-weight: 400;
  margin: 0;
}
.payment-title {
  border-top: 1px solid var(--border-light);
  padding-top: var(--space-3);
  margin-bottom: var(--space-2);
}

.payments {
  list-style: none;
  padding: 0;
  margin: 0 0 var(--space-2);
}
.payments li {
  background: var(--bg);
  border-radius: var(--radius-control);
  padding: var(--space-2) var(--space-3) 0;
  margin-bottom: var(--space-2);
}
.payment-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-1);
}
.status {
  font-weight: 600;
  margin: 0 0 var(--space-3);
}
.status.done {
  color: var(--ok);
}

/* Formas de pagamento: botões grandes, um toque lança o valor que falta. */
.methods {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.methods-label {
  grid-column: 1 / -1;
  margin: 0;
  font-size: 0.9rem;
}
.methods button {
  min-height: 48px;
  padding: var(--space-1) var(--space-2);
  white-space: normal;
  line-height: 1.2;
}

.undo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  background: var(--surface);
  border-color: var(--border-light);
}
.complete-error {
  margin: 0 0 var(--space-2);
}
.complete-error p {
  margin: 0;
  font-weight: 600;
}
.complete-error ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
}
.cell-error {
  color: var(--error);
  margin: var(--space-1) 0 0;
  font-size: 0.9rem;
  white-space: normal;
}
.saving {
  font-weight: 400;
}
.complete {
  min-height: 52px;
  font-size: 1.1rem;
}
.force {
  margin-top: var(--space-2);
}
.full {
  width: 100%;
}
.customer p {
  margin-bottom: var(--space-2);
}

.mobile-total {
  display: none;
}
@media (max-width: 1099px) {
  /* Barra presa no pé da tela: total à vista e atalho para o pagamento, que fica abaixo dos itens. */
  .mobile-total {
    position: sticky;
    bottom: 0;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin: var(--space-3) calc(-1 * var(--space-3)) calc(-1 * var(--space-3));
    padding: var(--space-2) var(--space-3);
    background: var(--surface);
    border-top: 0.5px solid var(--bar-border);
    border-radius: 0 0 var(--radius) var(--radius);
  }
  .mobile-total strong {
    font-size: 1.35rem;
  }
  /* Abaixo de 900px a barra de abas ocupa o pé da tela: o total para logo acima dela. */
  @media (max-width: 899px) {
    .mobile-total {
      bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom));
    }
  }
  #billing {
    scroll-margin-top: calc(var(--toolbar-height) + var(--space-3));
  }
}

.address {
  border: none;
  border-top: 1px solid var(--border-light);
  margin: var(--space-2) 0 0;
  padding: var(--space-3) 0 0;
}
.address legend {
  font-weight: 700;
  padding: 0;
}
.address-hint {
  font-size: 0.9rem;
}
</style>
