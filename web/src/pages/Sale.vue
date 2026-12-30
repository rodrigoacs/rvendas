<script setup>
// Venda no balcão. Toda mudança vai para a API, que recalcula e devolve o pedido inteiro:
// a tela nunca calcula total por conta própria, só o troco e o quanto falta pagar. Enquanto a API
// responde, nada trava: a linha mostra "salvando" e o total troca quando a resposta chega (D3).
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AddressFields from '../components/AddressFields.vue';
import AppDialog from '../components/AppDialog.vue';
import AppNotice from '../components/AppNotice.vue';
import AppSelect from '../components/AppSelect.vue';
import Autocomplete from '../components/Autocomplete.vue';
import BarcodeScanner from '../components/BarcodeScanner.vue';
import CustomerDialog from '../components/CustomerDialog.vue';
import FormField from '../components/FormField.vue';
import IconButton from '../components/IconButton.vue';
import Kbd from '../components/Kbd.vue';
import LoadState from '../components/LoadState.vue';
import QuantityStepper from '../components/QuantityStepper.vue';
import { addressFilled, emptyAddress } from '../composables/address.js';
import { ORDER_STATUS, decimal, fieldError, money, parseMoneyInput, parseNumber, quantity as qty, itemCode, withBrand } from '../composables/format.js';
import { showFormError } from '../composables/formError.js';
import { parseCodeEntry } from '../composables/productEntry.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';
import { useShortcuts } from '../composables/useShortcuts.js';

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

const notice = ref(null);
// Pedidos à API em andamento. Vão em fila: cada resposta traz o pedido inteiro, e uma resposta
// velha chegando depois de uma nova desfaria a mudança. Finalizar entra na mesma fila, então
// espera as gravações pendentes sem precisar travar o botão.
const pending = ref(0);
let queue = Promise.resolve();
function run(fn, options) {
  pending.value++;
  const task = queue.then(() => exec(fn, options));
  queue = task.catch(() => {});
  return task;
}

// O campo que salva sozinho leva :data-saving="pending": a cada gravação ele se redesenha e volta a mostrar
// o valor da API (digitar "5" onde já era "5,00" não muda o valor, só o texto).
// `errorAt` diz onde o erro aparece (perto do campo ou do botão); sem ele, vai para o topo.
async function exec(fn, { errorAt, input } = {}) {
  notice.value = null;
  removed.value = null;
  try {
    order.data.value = await fn();
    return true;
  } catch (e) {
    notice.value = { type: 'error', text: e.fields ? Object.values(e.fields).join(' ') : e.message, error: e, errorAt, input };
    // Sem resposta da API, a gravação pode ter entrado mesmo assim (até depois desta releitura): relê
    // o pedido agora e de novo se o Finalizar acusar total diferente, para a tela não ficar com
    // quantidade e total velhos.
    if (e.code === 'no_connection' || e.code === 'no_response' || e.fields?.payments) {
      order.data.value = await api.get(`/orders/${id}`).catch(() => order.data.value);
    }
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

// ---------- Produto: entra direto na venda; condição, marca e quantidade se trocam no item ----------
const productSearch = ref(null);
// O item novo entra na condição do último item: a venda costuma sair toda numa condição só.
const currentTerm = () => order.data.value?.items.at(-1)?.price_term ?? 'cash';

// Sem preço próprio na condição, vale o à vista (a API faz a mesma conta).
const priceFor = (product, code) => product.prices?.[code] ?? product.price;
// Opção da lista com o preço: a condição com preço próprio se destaca pelo valor diferente. A atual vai
// sem ele, para caber no campo fechado (o preço dela já está na linha do item).
function termOption(product, code, current) {
  const name = terms.data.value.find((t) => t.code === code).name;
  if (code === current) return name;
  const price = priceFor(product, code);
  return price == null ? `${name} · sem preço` : `${name} · ${money(price)}`;
}
// As outras marcas com o estoque, para escolher sem sair da venda; a atual sem ele, para caber no
// campo fechado. Duas com a mesma marca (ou sem marca) só se distinguem pelo código.
const brandOption = (p, list, current) => {
  const label = p.brand ?? 'Sem marca';
  const name = list.filter((b) => b.brand === p.brand).length > 1 ? `${label} (${p.sku})` : label;
  return p.id === current ? name : `${name} · estoque ${qty(p.stock, p.unit)}`;
};

function showError(e) {
  notice.value = { type: 'error', text: e.message };
}

// Linhas que acabaram de entrar e ainda esperam a API: aparecem na hora, com "salvando".
const adding = ref([]);
let addingKey = 0;

// Entra direto, na condição atual (D2). Escolhido pelo nome, o item já abre com marca e condição
// à vista para conferir; pelo leitor, não, para a lista não crescer a cada bipe.
async function addProduct(product, quantity = 1, { open = false } = {}) {
  const row = { key: ++addingKey, name: withBrand(product), sku: product.sku, unit: product.unit, quantity };
  adding.value.push(row);
  let term;
  const ok = await run(() => api.post(`/orders/${id}/items`, { product_id: product.id, price_term: (term = currentTerm()), quantity }));
  adding.value = adding.value.filter((r) => r.key !== row.key); // o array guarda proxies: compara pela chave
  const item = ok && toTop(product.id, term);
  if (open && item) openPanel(item);
}

// A linha em que se acabou de mexer (item novo, repetido, trocado) vai para o topo, junto do campo de
// produto: o repetido só soma na linha que já existe, e ela podia estar fora da tela.
const touched = ref({}); // id da linha -> vez em que foi mexida
function toTop(productId, term) {
  const line = order.data.value.items.find((i) => i.product_id === productId && i.price_term === term);
  if (line) touched.value[line.id] = ++addingKey;
  return line;
}

async function addByCode(text) {
  const { quantity, code } = parseCodeEntry(text);
  try {
    await addProduct(await api.get(`/products/code/${encodeURIComponent(code)}`), quantity);
  } catch (e) {
    notice.value = { type: 'error', text: e.status === 404 ? `Nenhum produto com o código ${code}. Confira o código ou digite parte do nome.` : e.message };
  }
}

// Vindo da Nova venda com um produto escolhido pela busca (?product=&quantity=).
if (route.query.product) {
  const { product, quantity } = route.query;
  router.replace({ query: {} });
  api.get(`/products/${product}`).then((p) => addProduct(p, parseNumber(String(quantity ?? 1)) || 1, { open: true }), showError);
}

async function select(product) {
  await addProduct(product, 1, { open: true });
  productSearch.value?.focus();
}
// Enter sem sugestão escolhida: o texto é um código (ou "3*código") e entra direto.
async function onConfirm(text) {
  if (text) await addByCode(text);
  productSearch.value?.focus();
}

// Item com gravação pendente mostra "salvando"; item aberto mostra preço e desconto para ajustar.
const savingItems = ref(new Set());
const openItem = ref(null);
// Item aberto: as marcas são os produtos de mesmo nome (por nome) e os preços por condição vêm do
// detalhe do produto (por id), que a lista não traz. Ficam guardados enquanto a venda está aberta.
const sameName = ref({});
const details = ref({});
async function openPanel(item) {
  openItem.value = item.id;
  try {
    const [same, full] = await Promise.all([
      sameName.value[item.name] ?? api.get(`/products?name=${encodeURIComponent(item.name)}&per_page=50`).then((r) => r.items),
      details.value[item.product_id] ?? api.get(`/products/${item.product_id}`),
    ]);
    sameName.value = { ...sameName.value, [item.name]: same };
    details.value = { ...details.value, [item.product_id]: full };
  } catch (e) {
    showError(e);
  }
}
const toggleItem = (item) => (openItem.value === item.id ? (openItem.value = null) : openPanel(item));
const itemProduct = (item) => sameName.value[item.name] && details.value[item.product_id];
const brandItems = (item) => sameName.value[item.name].map((p) => ({
  value: p.id, label: brandOption(p, sameName.value[item.name], item.product_id), disabled: priceFor(p, item.price_term) == null,
}));
const termItems = (item) => {
  const product = itemProduct(item);
  if (!product) return [{ value: item.price_term, label: item.price_term_name }];
  return terms.data.value.map((t) => ({ value: t.code, label: termOption(product, t.code, item.price_term), disabled: priceFor(product, t.code) == null }));
};
// Trocar marca ou condição troca a linha na API (nova id): o painel continua aberto na linha nova.
async function switchItem(item, field, value) {
  const want = { product_id: item.product_id, price_term: item.price_term, [field]: value };
  const change = changeItem(item, field, value);
  // A linha vai ser redesenhada e levaria o foco junto: já passa para o campo de produto, e o código
  // lido enquanto grava não se perde. Recusada, o foco volta ao campo trocado, onde está o erro.
  await nextTick();
  productSearch.value?.focus();
  if (!(await change)) {
    await nextTick();
    return document.getElementById(`${field === 'price_term' ? 'term' : 'brand'}-${item.id}`)?.focus();
  }
  const line = toTop(want.product_id, want.price_term);
  if (line) await openPanel(line);
}
const switchError = (item) => ([`item-${item.id}-product_id`, `item-${item.id}-price_term`].includes(notice.value?.errorAt) ? notice.value.text : null);
async function changeItem(item, field, value) {
  savingItems.value = new Set(savingItems.value).add(item.id);
  const ok = await run(() => api.patch(`/orders/${id}/items/${item.id}`, { [field]: value }), { errorAt: `item-${item.id}-${field}`, input: value });
  const rest = new Set(savingItems.value);
  rest.delete(item.id);
  savingItems.value = rest;
  return ok;
}
// Preço e desconto do item aceitam "R$ 22,80" e "22,80"; o desconto também "5%" do item.
function changeItemMoney(item, field, text) {
  const gross = Number(item.unit_price) * Number(item.quantity);
  const r = parseMoneyInput(text, field === 'discount' ? { percentOf: gross } : {});
  if (r.error) {
    notice.value = { type: 'error', text: r.error, error: { fields: { [field]: r.error } }, errorAt: `item-${item.id}-${field}`, input: text };
    return;
  }
  return changeItem(item, field, r.value);
}
// Quantidade pedida enquanto a gravação não volta: o − e o + mostram o número na hora e contam a
// partir dele, e vai um pedido por item de cada vez, sempre com o último valor. Sem isso, cada
// clique durante a espera mandava a mesma quantidade de novo e a fila de "salvando" só crescia.
const wanted = ref({});
async function changeQuantity(item, q) {
  const sending = item.id in wanted.value;
  wanted.value = { ...wanted.value, [item.id]: q };
  if (sending) return;
  let sent;
  do {
    sent = wanted.value[item.id];
    if (!(await changeItem(item, 'quantity', sent))) break;
  } while (wanted.value[item.id] !== sent);
  const { [item.id]: _, ...rest } = wanted.value;
  wanted.value = rest;
}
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
  productSearch.value?.focus();
  const body = { product_id: item.product_id, price_term: item.price_term, quantity: item.quantity };
  if (!(await run(() => api.post(`/orders/${id}/items`, body)))) return;
  const back = toTop(item.product_id, item.price_term);
  if (Number(item.discount) > 0 && back) await changeItem(back, 'discount', item.discount);
}
const changeOrder = (body, errorAt) => run(() => api.patch(`/orders/${id}`, body), { errorAt, input: errorAt && body[errorAt] });

// Desconto e taxa de entrega aceitam "R$ 5", "5,50" e, no desconto, "5%" do subtotal. O valor
// entendido aparece embaixo do campo; o limite de desconto continua sendo conferido na API.
// Desconto em %: o campo continua mostrando "5%" (e o valor entendido ao lado) enquanto o subtotal
// for o mesmo da conta; mudou o subtotal, o desconto é o valor fixo que a API guardou.
const discountPercent = ref(null);
const percentShown = computed(() => {
  const o = order.data.value;
  return discountPercent.value && Number(o.discount) > 0 && Number(o.subtotal) === discountPercent.value.subtotal ? discountPercent.value.text : null;
});
async function changeMoney(field, text) {
  const subtotal = Number(order.data.value.subtotal);
  const r = parseMoneyInput(text, field === 'discount' ? { percentOf: subtotal } : {});
  if (r.error) {
    notice.value = { type: 'error', text: r.error, error: { fields: { [field]: r.error } }, errorAt: field, input: text };
    return;
  }
  if (field === 'discount') discountPercent.value = r.label ? { text: String(text).replace(/\s/g, ''), subtotal } : null;
  await changeOrder({ [field]: r.value }, field);
}

// ---------- Teclado: os atalhos de PDV (tabela em useShortcuts.js) ----------
const customerSearch = ref(null);
const customerOpen = ref(false);
async function openCustomer() {
  customerOpen.value = true;
  await nextTick();
  customerSearch.value?.focus();
}
async function pickCustomer(customerId) {
  if (await changeOrder({ customer_id: customerId })) customerOpen.value = false;
}
const discountInput = ref(null);
const methodsGroup = ref(null);
const finishSale = () => completeButton.value && !completeButton.value.$el.disabled && complete();
const focusFirstMethod = () => methodsGroup.value?.querySelector('button:not(:disabled)')?.focus();
function clearEntry() {
  productSearch.value?.clear();
  productSearch.value?.focus();
}
useShortcuts({
  product: () => productSearch.value?.focus(),
  customer: openCustomer,
  discount: () => discountInput.value?.inputRef.focus(),
  receive: focusFirstMethod,
  finish: finishSale,
  clear: clearEntry,
});

// ---------- Cliente ----------
const CUSTOMER_TYPES = [{ value: 'PF', label: 'Pessoa física' }, { value: 'PJ', label: 'Pessoa jurídica' }];
const registerOpen = ref(false);
const blankCustomer = () => ({ type: 'PF', name: '', document: '', mobile: '' });
const newCustomer = ref(blankCustomer());
const newAddress = ref(emptyAddress());
const customerError = ref(null);
const registerForm = ref(null);
const { busy, guard } = useBusy();

// O nome buscado e não achado já vem no cadastro. Só texto com letra: número pode ser CPF ou celular.
function openRegister() {
  const term = customerSearch.value?.term.trim() ?? '';
  if (/\p{L}/u.test(term) && !newCustomer.value.name) newCustomer.value.name = term;
  customerOpen.value = false;
  registerOpen.value = true;
}

const registerCustomer = guard(async () => {
  customerError.value = null;
  try {
    const body = { ...newCustomer.value, ...(addressFilled(newAddress.value) && { addresses: [newAddress.value] }) };
    const customer = await api.post('/customers', body);
    await pickCustomer(customer.id);
    registerOpen.value = false;
    newCustomer.value = blankCustomer();
    newAddress.value = emptyAddress();
  } catch (e) {
    customerError.value = e;
    showFormError(registerForm.value);
  }
});

// ---------- Pagamento ----------
const payments = ref([]);
const total = computed(() => order.data.value?.total ?? 0);
// Na tela o último item mexido fica no topo, junto do campo de produto; a notinha segue a ordem de entrada.
const newestFirst = computed(() => order.data.value.items.toReversed().sort((a, b) => (touched.value[b.id] ?? 0) - (touched.value[a.id] ?? 0)));
const hasItems = computed(() => order.data.value?.items.length > 0);
// "3 itens · 6 unidades": as unidades só somam quando tudo é contado inteiro (metro e quilo não somam).
const itemsTitle = computed(() => {
  const items = order.data.value?.items ?? [];
  const n = items.length + adding.value.length;
  const text = `${n} ${n === 1 ? 'item' : 'itens'}`;
  const qs = items.map((i) => Number(i.quantity));
  const units = qs.every(Number.isInteger) ? qs.reduce((a, b) => a + b, 0) : 0;
  return units > n ? `${text} · ${units.toLocaleString('pt-BR')} unidades` : text;
});
const paid = computed(() => payments.value.reduce((t, p) => t + Math.round((parseNumber(p.amount) || 0) * 100), 0) / 100);
const remaining = computed(() => Math.round((total.value - paid.value) * 100) / 100);
// O total mudou (entrega, desconto, item) com o pagamento já fechado: o valor acompanha, senão a venda
// trava pedindo a diferença. Pagamento dividido: quem absorve é o dinheiro; o resto pode já ter passado
// na maquininha. Valor parcial digitado pela pessoa não muda.
watch(total, (now, before) => {
  const p = payments.value.length === 1 ? payments.value[0] : payments.value.find((x) => x.method === 'cash');
  const amount = p && parseNumber(p.amount) + remaining.value;
  if (paid.value === before && amount > 0) p.amount = amount.toFixed(2).replace('.', ',');
});
const change = (p) => {
  const r = parseNumber(p.amount_received) - parseNumber(p.amount);
  return Number.isFinite(r) && r > 0 ? r : 0;
};
// Formas já lançadas ficam marcadas nos botões, para ver de relance como a venda está sendo paga.
const chosenMethods = computed(() => new Set(payments.value.map((p) => p.method)));
const methodName = (code) => methods.data.value?.find((m) => m.code === code)?.name ?? code;

const receivedInput = ref(null);
// Celular: com o painel de pagamento à vista a barra do total sai, para não sobrarem dois botões que concluem.
const billing = ref(null);
const billingSeen = ref(false);
watch(billing, (el, _, onCleanup) => {
  if (!el) return;
  const observer = new IntersectionObserver(([entry]) => (billingSeen.value = entry.isIntersecting), { rootMargin: '0px 0px -300px' });
  observer.observe(el);
  onCleanup(() => observer.disconnect());
});
const completeButton = ref(null);

// Um toque por forma: lança o que falta pagar nela. Dinheiro já leva o foco para o valor recebido.
// Com uma forma só e o pagamento fechado, tocar outra troca a forma (escolheu Pix por engano).
async function receive(method) {
  if (remaining.value <= 0 && payments.value.length === 1) payments.value = [];
  payments.value.push({ method, amount: remaining.value.toFixed(2).replace('.', ','), amount_received: '' });
  await nextTick();
  if (method === 'cash') receivedInput.value?.inputRef.focus();
  else completeButton.value?.$el.focus();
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
  if (ok) router.push({ name: 'sale-done', params: { id } });
  else forceOpen.value = false;
}

const outOfStock = computed(() => notice.value?.errorAt === 'complete' && notice.value.error?.status === 409);

const cancelOpen = ref(false);
const cancel = guard(async () => {
  if (await run(() => api.post(`/orders/${id}/cancel`, {}))) router.push({ name: 'sale' });
});
</script>

<template>
  <LoadState :loading="order.loading.value && !order.data.value" :error="!order.data.value ? order.error.value : null" @retry="order.reload">
    <template v-if="order.data.value">
      <div v-if="order.data.value.status !== 'open'">
        <h1>Venda nº {{ order.data.value.number }}</h1>
        <AppNotice type="warning">
          Esta venda está {{ ORDER_STATUS[order.data.value.status].toLowerCase() }} e não pode mais mudar.
          <RouterLink :to="{ name: 'order', params: { id } }">Ver a venda</RouterLink>
        </AppNotice>
      </div>

      <div v-else class="sale">
        <AppNotice v-if="notice && !notice.errorAt" class="top-notice" :type="notice.type" role="alert">{{ notice.text }}</AppNotice>
        <AppNotice v-if="removed" class="undo top-notice" role="status">
          <span>{{ withBrand(removed) }} saiu da venda.</span>
          <UButton @click="undoRemove">Desfazer</UButton>
        </AppNotice>

        <!-- Número, cliente (consumidor final por padrão, F4 troca) e orçamento numa linha só. -->
        <header class="sale-head">
          <h1>Venda nº {{ order.data.value.number }}</h1>
          <p class="sale-customer">
            <template v-if="order.data.value.customer">{{ order.data.value.customer.name }} · <UButton variant="link" @click="openCustomer">Trocar cliente</UButton></template>
            <template v-else>Consumidor final · <UButton variant="link" @click="openCustomer">Cliente</UButton></template>
            <Kbd action="customer" />
          </p>
          <RouterLink :to="{ name: 'receipt', params: { id } }" class="head-link" target="_blank">Imprimir orçamento</RouterLink>
        </header>

        <div class="columns">
          <div class="main">
            <!-- Entrada de produto: código ou nome, o produto entra direto na venda (D2). -->
            <section class="block-box entry" aria-labelledby="entry-title">
              <h2 id="entry-title" class="visually-hidden">Adicionar produto</h2>
              <div class="entry-line">
              <Autocomplete
                ref="productSearch"
                label="Produto"
                hide-label
                path="/products"
                placeholder="Código ou nome do produto"
                hint="Código lido entra direto. 3*CIM-50 lança três."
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
                <template #end><Kbd action="product" /></template>
              </Autocomplete>
              <BarcodeScanner compact continuous class="camera" @detected="onConfirm" />
              </div>

            </section>

            <!-- Itens da venda -->
            <section class="items-card" aria-labelledby="items-title">
              <h2 id="items-title" class="items-title"><span class="mobile-only">Venda nº {{ order.data.value.number }} · </span>{{ hasItems || adding.length ? itemsTitle : 'Nenhum item' }}</h2>
              <p v-if="!hasItems && !adding.length" class="empty muted">Leia o código de barras ou digite o nome do produto no campo acima.</p>
              <ul v-else class="items" role="list">
                <li v-for="row in adding.toReversed()" :key="`adding-${row.key}`" class="item">
                  <span class="item-main">
                    <span class="item-name">{{ row.name }}</span>
                    <span class="item-meta muted num">{{ row.sku }} <span class="saving">· ● salvando</span></span>
                  </span>
                  <span class="item-qty num">{{ qty(row.quantity, row.unit) }}</span>
                </li>
                <li v-for="item in newestFirst" :key="item.id" class="item" :class="{ open: openItem === item.id }">
                  <!-- Tocar no nome abre preço e desconto do item; a linha fica com o que se mexe sempre. -->
                  <UButton
                    class="item-main"
                    :aria-expanded="openItem === item.id"
                    :aria-controls="`item-panel-${item.id}`"
                    @click="toggleItem(item)"
                  >
                    <span class="item-head">
                      <span class="item-name">{{ withBrand(item) }}</span>
                      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                    </span>
                    <span class="item-meta muted num">
                      {{ itemCode(item) }} · {{ money(item.unit_price) }} / {{ item.unit }}
                      <template v-if="Number(item.discount)"> · desconto {{ money(item.discount) }}</template>
                      <span v-if="savingItems.has(item.id)" class="saving"> · ● salvando</span>
                    </span>
                  </UButton>
                  <QuantityStepper :value="wanted[item.id] ?? item.quantity" :unit="item.unit" :label="withBrand(item)" @change="(q) => changeQuantity(item, q)" />
                  <strong class="item-total num">{{ money(item.total) }}</strong>
                  <IconButton icon="trash" :label="`Remover ${withBrand(item)}`" class="item-remove" @click="removeItem(item)" />
                  <p v-if="errorIn(`item-${item.id}-quantity`, 'quantity')" class="cell-error item-error" role="alert">
                    {{ errorIn(`item-${item.id}-quantity`, 'quantity') }}
                  </p>
                  <div v-if="openItem === item.id" :id="`item-panel-${item.id}`" class="item-panel">
                    <!-- Os quatro no bloco cinza do stepper (rótulo pequeno dentro, valor em negrito), em dois
                         pares: o que é (marca e condição) e quanto custa (preço e desconto). -->
                    <div class="options">
                      <div v-if="sameName[item.name]?.length > 1" class="picker">
                        <label :for="`brand-${item.id}`">Marca</label>
                        <AppSelect :id="`brand-${item.id}`" variant="none" :model-value="item.product_id" :items="brandItems(item)" @update:model-value="(v) => switchItem(item, 'product_id', v)" />
                      </div>
                      <div v-if="terms.data.value?.length > 1" class="picker">
                        <label :for="`term-${item.id}`">Condição</label>
                        <AppSelect :id="`term-${item.id}`" variant="none" :model-value="item.price_term" :items="termItems(item)" :disabled="!itemProduct(item)" @update:model-value="(v) => switchItem(item, 'price_term', v)" />
                      </div>
                      <p v-if="switchError(item)" class="cell-error span-all" role="alert">{{ switchError(item) }}</p>
                      <div v-if="can('change_price')" class="picker" :class="{ invalid: errorIn(`item-${item.id}-unit_price`, 'unit_price') }">
                        <label :for="`price-${item.id}`">Preço</label>
                        <UInput
                          :id="`price-${item.id}`"
                          class="num"
                          :model-value="draft(`item-${item.id}-unit_price`) ?? decimal(item.unit_price)"
                          :data-saving="pending"
                          inputmode="decimal"
                          enterkeyhint="done"
                          :aria-invalid="errorIn(`item-${item.id}-unit_price`, 'unit_price') ? 'true' : undefined"
                          :aria-describedby="Number(item.list_price) !== Number(item.unit_price) ? `list-${item.id}` : undefined"
                          @change="changeItemMoney(item, 'unit_price', $event.target.value)"
                        />
                      </div>
                      <div class="picker" :class="{ invalid: errorIn(`item-${item.id}-discount`, 'discount') }">
                        <label :for="`discount-${item.id}`">Desconto</label>
                        <UInput
                          :id="`discount-${item.id}`"
                          class="num"
                          :model-value="draft(`item-${item.id}-discount`) ?? (Number(item.discount) ? decimal(item.discount) : '')"
                          :data-saving="pending"
                          inputmode="decimal"
                          enterkeyhint="done"
                          placeholder="R$ ou %"
                          :aria-invalid="errorIn(`item-${item.id}-discount`, 'discount') ? 'true' : undefined"
                          @change="changeItemMoney(item, 'discount', $event.target.value)"
                        />
                      </div>
                      <p v-for="field in ['unit_price', 'discount']" v-show="errorIn(`item-${item.id}-${field}`, field)" :key="field" class="cell-error span-all" role="alert">
                        {{ errorIn(`item-${item.id}-${field}`, field) }}
                      </p>
                    </div>
                    <p v-if="Number(item.list_price) !== Number(item.unit_price)" :id="`list-${item.id}`" class="list-price muted num">Preço de tabela {{ money(item.list_price) }}</p>
                  </div>
                </li>
              </ul>
            </section>

            <details class="notes" :open="!!order.data.value.notes">
              <summary>Observações para a notinha</summary>
              <FormField v-slot="f" label="Observações" :error="errorIn('notes', 'notes')">
                <UTextarea :id="f.id" :model-value="draft('notes') ?? order.data.value.notes ?? ''" :data-saving="pending" :aria-invalid="f.invalid" :aria-describedby="f.describedby" @change="changeOrder({ notes: $event.target.value }, 'notes')" />
              </FormField>
            </details>
          </div>

          <!-- Total e pagamento: o foco da tela. -->
          <section id="billing" ref="billing" class="block-box billing" aria-label="Total e pagamento">
            <p class="total-label">Total <span v-if="pending" class="saving" role="status">● salvando</span></p>
            <p class="total-big num" aria-live="polite" :aria-busy="pending > 0">{{ money(total) }}</p>

            <div class="adjust">
              <label for="order-discount">Desconto</label>
              <span v-if="percentShown" id="order-discount-label" class="understood num">= {{ money(order.data.value.discount) }}</span>
              <UInput
                id="order-discount"
                ref="discountInput"
                class="short"
                :model-value="draft('discount') ?? percentShown ?? (Number(order.data.value.discount) ? decimal(order.data.value.discount) : '')"
                :data-saving="pending"
                inputmode="decimal" enterkeyhint="done"
                placeholder="R$ ou %"
                :aria-invalid="errorIn('discount', 'discount') ? 'true' : undefined"
                :aria-describedby="errorIn('discount', 'discount') ? 'order-discount-error' : percentShown ? 'order-discount-label' : undefined"
                @change="changeMoney('discount', $event.target.value)"
              />
            </div>
            <p v-if="errorIn('discount', 'discount')" id="order-discount-error" class="cell-error" role="alert">{{ errorIn('discount', 'discount') }}</p>
            <div class="adjust">
              <label for="order-delivery-fee">Taxa de entrega</label>
              <UInput
                id="order-delivery-fee"
                class="short"
                :model-value="draft('delivery_fee') ?? (Number(order.data.value.delivery_fee) ? decimal(order.data.value.delivery_fee) : '')"
                :data-saving="pending"
                inputmode="decimal" enterkeyhint="done"
                placeholder="0,00"
                :aria-invalid="errorIn('delivery_fee', 'delivery_fee') ? 'true' : undefined"
                :aria-describedby="errorIn('delivery_fee', 'delivery_fee') ? 'order-delivery-fee-error' : undefined"
                @change="changeMoney('delivery_fee', $event.target.value)"
              />
            </div>
            <p v-if="errorIn('delivery_fee', 'delivery_fee')" id="order-delivery-fee-error" class="cell-error" role="alert">{{ errorIn('delivery_fee', 'delivery_fee') }}</p>
            <p v-if="Number(order.data.value.discount) || Number(order.data.value.delivery_fee)" class="subtotal muted num">Subtotal dos itens {{ money(order.data.value.subtotal) }}</p>

            <!-- Ordem fixa da loja (Empresa e lojas): as duas primeiras grandes, as outras numa linha menor. -->
            <div ref="methodsGroup" class="methods" role="group" aria-labelledby="methods-label">
              <p id="methods-label" class="methods-label">{{ payments.length && remaining > 0 ? 'Receber o restante em' : 'Receber em' }} <Kbd action="receive" /></p>
              <UButton
                v-for="(m, i) in methods.data.value"
                :key="m.code"
                :class="[i < 2 ? 'method-big' : 'method-small', { chosen: chosenMethods.has(m.code) }]"
                :disabled="!hasItems || (payments.length > 1 && remaining <= 0)"
                @click="receive(m.code)"
              >
                <svg v-if="chosenMethods.has(m.code)" class="done-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                {{ m.name }}<span v-if="chosenMethods.has(m.code)" class="visually-hidden">, escolhida</span>
              </UButton>
            </div>

            <ul v-if="payments.length" class="payments">
              <li v-for="(p, i) in payments" :key="i">
                <div class="pay-row">
                  <label :for="`pay-${i}`">{{ methodName(p.method) }}</label>
                  <UInput :id="`pay-${i}`" v-model="p.amount" class="num short" inputmode="decimal" enterkeyhint="done" :aria-invalid="fieldError(completeError, `payments.${i}.amount`) ? 'true' : undefined" />
                  <IconButton icon="trash" :label="`Remover pagamento em ${methodName(p.method)}`" @click="payments.splice(i, 1)" />
                </div>
                <p v-if="fieldError(completeError, `payments.${i}.amount`)" class="cell-error" role="alert">{{ fieldError(completeError, `payments.${i}.amount`) }}</p>
                <div v-if="p.method === 'cash'" class="pay-row">
                  <label :for="`received-${i}`">Recebido</label>
                  <span v-if="change(p)" class="change num">troco {{ money(change(p)) }}</span>
                  <UInput :id="`received-${i}`" :ref="(el) => el && (receivedInput = el)" v-model="p.amount_received" class="num short" inputmode="decimal" :aria-invalid="fieldError(completeError, `payments.${i}.amount_received`) ? 'true' : undefined" />
                  <span class="icon-space" aria-hidden="true"></span>
                </div>
                <p v-if="fieldError(completeError, `payments.${i}.amount_received`)" class="cell-error" role="alert">{{ fieldError(completeError, `payments.${i}.amount_received`) }}</p>
              </li>
            </ul>

            <p v-if="payments.length" class="status num" :class="{ 'negative-value': remaining < 0, done: remaining === 0 }" aria-live="polite">
              <svg v-if="remaining === 0" class="done-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              {{ remaining > 0 ? `Falta receber ${money(remaining)}` : remaining < 0 ? `Pagamentos passam do total em ${money(-remaining)}` : 'Pagamento completo' }}
            </p>

            <!-- O erro de finalizar fica junto do botão: no topo, quem está no fim da tela não o veria. -->
            <AppNotice v-if="completeError" type="error" class="complete-error" role="alert">
              <p>{{ completeError.message }}</p>
              <ul v-if="completeProblems.length">
                <li v-for="text in completeProblems" :key="text">{{ text }}</li>
              </ul>
            </AppNotice>
            <UButton
              ref="completeButton"
              class="full complete" color="finish" variant="solid"
              :disabled="completing || !hasItems || remaining !== 0 || !payments.length"
              @click="complete()"
            >
              <Kbd action="finish" />
              {{ completing ? 'Finalizando...' : `Finalizar · ${money(total)}` }}
            </UButton>
            <UButton v-if="outOfStock && can('sell_without_stock')" class="full force" color="error" @click="forceOpen = true">Vender mesmo sem estoque</UButton>
            <p class="billing-foot"><UButton variant="link" @click="cancelOpen = true">Cancelar venda</UButton></p>
          </section>
        </div>

        <!-- Celular: o total fica sempre à vista e leva ao pagamento, que fica no fim da tela. -->
        <div v-if="hasItems && !billingSeen" class="mobile-total">
          <p class="num"><span class="muted">Total</span><strong>{{ money(total) }}</strong></p>
          <UButton href="#billing" external color="finish" variant="solid" class="to-billing">Receber</UButton>
        </div>
      </div>

      <CustomerDialog
        ref="customerSearch"
        :open="customerOpen"
        :customer="order.data.value.customer"
        intro="Consumidor final. Escolha um cliente só se a venda precisar de nome na notinha."
        @pick="pickCustomer"
        @close="customerOpen = false"
      >
        <template #footer><UButton @click="openRegister">Cadastrar cliente novo</UButton></template>
      </CustomerDialog>

      <AppDialog :open="registerOpen" title="Cadastrar cliente" :error="customerError" @close="registerOpen = false">
        <form ref="registerForm" novalidate @submit.prevent="registerCustomer">
          <FormField v-slot="f" label="Tipo">
            <AppSelect :id="f.id" v-model="newCustomer.type" :items="CUSTOMER_TYPES" />
          </FormField>
          <FormField v-slot="f" label="Nome" :error="fieldError(customerError, 'name')">
            <UInput :id="f.id" v-model="newCustomer.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="grid">
            <FormField v-slot="f" :label="newCustomer.type === 'PF' ? 'CPF (opcional)' : 'CNPJ'" :error="fieldError(customerError, 'document')">
              <UInput :id="f.id" v-model="newCustomer.document" inputmode="text" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Celular" :error="fieldError(customerError, 'mobile')">
              <UInput :id="f.id" v-model="newCustomer.mobile" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <fieldset class="address">
            <legend>Endereço</legend>
            <p class="muted address-hint">Para entrega e para a notinha. Se preencher, informe ao menos rua, cidade e UF.</p>
            <AddressFields :address="newAddress" :error="customerError" error-prefix="addresses.0." />
          </fieldset>
          <div class="dialog-footer">
            <UButton @click="registerOpen = false">Cancelar</UButton>
            <UButton type="submit" color="primary" variant="solid" :disabled="busy">Cadastrar e usar na venda</UButton>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="forceOpen" title="Finalizar sem estoque?" @close="forceOpen = false">
        <form @submit.prevent="complete({ force: true })">
          <p>O estoque desses itens vai ficar negativo. Diga o motivo, ele fica registrado na movimentação.</p>
          <FormField v-slot="f" label="Motivo">
            <UInput :id="f.id" v-model="forceReason" required />
          </FormField>
          <div class="dialog-footer">
            <UButton @click="forceOpen = false">Voltar</UButton>
            <UButton type="submit" color="error" :disabled="completing || !forceReason.trim()">Finalizar sem estoque</UButton>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="cancelOpen" title="Cancelar esta venda?" @close="cancelOpen = false">
        <p>A venda nº {{ order.data.value.number }} ainda não foi finalizada, então o estoque não muda.</p>
        <div class="dialog-footer">
          <UButton @click="cancelOpen = false">Voltar</UButton>
          <UButton color="error" :disabled="busy" @click="cancel">Cancelar a venda</UButton>
        </div>
      </AppDialog>
    </template>
  </LoadState>
</template>

<style scoped>
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}
/* Desktop: itens à esquerda, total e pagamento presos à direita enquanto a lista cresce. */
@media (min-width: 1100px) {
  .columns {
    grid-template-columns: minmax(0, 1fr) 22rem;
    align-items: start;
  }
  .billing {
    position: sticky;
    top: calc(var(--toolbar-height) + var(--space-3));
  }
}

/* Topo: número da venda, cliente e o orçamento como link na ponta. */
.sale-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
  margin-bottom: var(--space-3);
}
.sale-head h1 {
  margin: 0;
}
.sale-customer {
  margin: 0;
  color: var(--text-muted);
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}
.sale-customer button {
  min-height: var(--target);
  padding: 0 2px;
}
.head-link {
  margin-left: auto;
}

/* Entrada: campo grande porque é o mais usado, com o F2 dentro. A câmera (só em tela de toque) ao lado. */
.entry-line {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
}
.entry-line > :first-child {
  flex: 1;
  min-width: 0;
}
.entry :deep(.field) {
  margin: 0;
}
.entry :deep(input[type='search']) {
  min-height: max(40px, var(--target));
}
@media (hover: hover) {
  .entry :deep(input[type='search']) {
    padding-right: 3.5rem; /* espaço do F2 dentro do campo */
  }
}

/* Campos do item aberto em duas colunas da mesma largura. */
.options {
  flex: 1 0 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}
.span-all {
  grid-column: 1 / -1;
}
/* Rótulo e campo num bloco só, com o contorno dos campos. */
.picker {
  display: flex;
  align-items: center;
  min-width: 0;
  padding-left: var(--space-3);
  border-radius: var(--radius-control);
  box-shadow: inset 0 0 0 1px var(--border);
}
.picker:focus-within {
  outline: 2px solid var(--tint);
  outline-offset: 2px;
}
.picker label {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 400;
  color: var(--text-muted);
  white-space: nowrap;
}
.picker :deep([role='combobox']) {
  flex: 1;
  width: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  font-weight: 600;
  padding-block: 0;
}
.picker :deep(input) {
  flex: 1;
  width: 100%;
  min-width: 0;
  border: none;
  box-shadow: none; /* o erro marca o bloco inteiro (.invalid) */
  background: transparent;
  font-weight: 600;
  text-align: right;
  padding: 0 var(--space-3) 0 var(--space-2);
}
.picker :deep([role='combobox']:focus-visible),
.picker :deep(input:focus-visible) {
  outline: none; /* o anel fica no bloco inteiro (:focus-within) */
}
.picker > :last-child {
  min-width: 0;
}
.picker.invalid {
  box-shadow: inset 0 0 0 2px var(--error);
}
.list-price {
  flex-basis: 100%;
  font-size: 0.82rem;
  text-align: right;
}
/* Celular: marca e condição, de texto longo, uma por linha; preço e desconto continuam lado a lado. */
@media (max-width: 700px) {
  .options .picker:has([role='combobox']) {
    grid-column: 1 / -1;
  }
  .picker:has([role='combobox']) label {
    flex: 0 0 4.5rem;
  }
}

/* Itens: um grupo branco com "3 itens · 6 unidades" no topo e uma linha por item. */
.items-card {
  background: var(--surface);
  box-shadow: var(--card-line);
  border-radius: var(--radius);
  margin-bottom: var(--space-3);
}
.items-title {
  margin: 0;
  padding: var(--space-3) var(--space-3) var(--space-2);
  font-size: 0.85rem;
  font-weight: 400;
  color: var(--text-muted);
}
.empty {
  margin: 0;
  padding: 0 var(--space-3) var(--space-4);
}
.short {
  flex-shrink: 0; /* o troco comprido quebra, o campo não encolhe */
  width: 5.5rem;
}
.short :deep(input) {
  text-align: right;
}
.items {
  list-style: none;
  margin: 0;
  padding: 0;
}
.item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto 6.5rem auto;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
  border-top: 1px solid var(--border-light);
}
.item-main {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  min-height: var(--target);
  padding: var(--space-1) 0;
  border: none;
  background: none;
  color: var(--text);
  font-weight: 400;
  text-align: left;
  white-space: normal;
}
.item-main:hover {
  background: none;
  color: var(--text);
}
/* A seta diz que o item abre (marca, condição, preço e desconto) e gira quando está aberto. */
.item-head {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  max-width: 100%;
  min-width: 0;
}
.chevron {
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: var(--text-muted);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.item-main[aria-expanded='true'] .chevron {
  transform: rotate(90deg);
}
@media (prefers-reduced-motion: no-preference) {
  .chevron {
    transition: transform 0.15s ease-out;
  }
}
.item-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.item-meta {
  font-size: 0.82rem;
}
.item-total {
  color: var(--text);
  text-align: right;
}
.item-qty {
  grid-column: 2 / -1;
}
.item-error,
.item-panel {
  grid-column: 1 / -1;
  margin: 0;
}
.item-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-1) var(--space-3);
  padding: var(--space-2) var(--space-1) var(--space-1) 0; /* fecha 1rem à direita, como à esquerda */
}
.item-panel p {
  margin: 0;
}

.notes summary {
  cursor: pointer;
  color: var(--tint);
  text-decoration: underline;
  text-underline-offset: 0.15em;
  min-height: var(--target);
  display: inline-flex;
  align-items: center;
}
.notes[open] {
  background: var(--surface);
  box-shadow: var(--card-line);
  border-radius: var(--radius);
  padding: 0 var(--space-3) var(--space-3);
}
.notes .field {
  margin: 0;
}

/* Total: o maior texto da tela, em preto e negrito, para o operador e o cliente lerem de longe. */
.total-label {
  margin: 0;
  color: var(--text-muted);
}
.total-big {
  font-size: 2.25rem;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.05;
  color: var(--text);
  margin: 0 0 var(--space-3);
}
/* Desconto e taxa: rótulo à esquerda, o valor entendido e o campo à direita. */
.adjust {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}
.adjust label {
  margin: 0 auto 0 0;
  font-weight: 400;
}
.understood {
  font-size: 0.82rem;
  color: var(--ok);
}
.subtotal {
  font-size: 0.82rem;
  text-align: right;
  margin: 0 0 var(--space-2);
}

/* Formas de pagamento na ordem fixa da loja: as duas primeiras grandes, no tom claro da cor
   principal; as outras numa linha de botões menores. Um toque lança o valor que falta. */
.methods {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-2);
  margin: var(--space-3) 0;
}
.methods-label {
  grid-column: 1 / -1;
  margin: 0;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.methods button {
  padding: var(--space-1) var(--space-2);
  white-space: normal;
  line-height: 1.2;
}
.method-big {
  grid-column: span 3;
  min-height: 56px;
  font-size: 1rem;
  background: var(--primary-light);
  color: var(--primary);
}
.method-big:hover:not(:disabled) {
  background: color-mix(in srgb, var(--primary) 20%, white);
  color: var(--primary);
}
/* Forma já lançada: borda da cor principal e o visto, para não depender só da cor. */
.methods button.chosen {
  border: 2px solid var(--primary);
  background: var(--primary-light);
  color: var(--primary);
  font-weight: 700;
  gap: var(--space-1);
}
.methods .done-mark {
  flex-shrink: 0;
}
.method-small {
  grid-column: span 2;
  min-height: max(44px, var(--target));
}

/* Pagamentos lançados: forma e valor numa linha, como na notinha. */
.payments {
  list-style: none;
  padding: var(--space-2) 0 0;
  margin: 0;
  border-top: 1px solid var(--border-light);
}
.pay-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
}
.pay-row label {
  margin: 0 auto 0 0;
  font-weight: 400;
}
.change {
  font-size: 0.85rem;
  font-weight: 600;
}
.icon-space {
  width: var(--target);
  flex-shrink: 0;
}
.status {
  font-weight: 600;
  margin: var(--space-2) 0 var(--space-3);
}
.status.done {
  color: var(--ok);
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.done-mark {
  width: 1.2em;
  height: 1.2em;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.undo {
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--border-light);
}
.undo :deep([data-slot='description']) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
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
  color: var(--yellow-text);
}
.complete {
  min-height: 44px;
  font-size: 1rem;
  gap: var(--space-2);
}
.force {
  margin-top: var(--space-2);
}
.full {
  width: 100%;
}
.billing-foot {
  margin: var(--space-2) 0 0;
  text-align: right;
}
.billing-foot button {
  min-height: var(--target);
  font-size: 0.9rem;
}

.mobile-only,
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
    border-top: 1px solid var(--bar-border);
  }
  .mobile-total p {
    margin: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }
  .mobile-total .muted {
    font-size: 0.8rem;
  }
  .mobile-total strong {
    color: var(--text);
    font-size: 1.4rem;
  }
  .mobile-total .to-billing {
    min-width: 8rem;
    font-size: 1rem;
  }
  @media (max-width: 899px) {
    .mobile-total {
      bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom));
    }
  }
  #billing {
    scroll-margin-top: calc(var(--toolbar-height) + var(--space-3));
  }
}

/* Celular: o campo vem primeiro (com a câmera ao lado), depois "Venda nº · itens" e um cartão por item. */
@media (max-width: 700px) {
  .sale {
    display: flex;
    flex-direction: column;
  }
  .columns,
  .main {
    display: contents;
  }
  .top-notice {
    order: -2;
  }
  .entry {
    order: -1;
    background: none;
    box-shadow: none;
    padding: 0;
  }
  .sale-head {
    margin: 0;
  }
  /* O número aparece no título da lista; o h1 fica para o leitor de tela. */
  .sale-head h1 {
    position: absolute;
    clip-path: inset(50%);
  }
  .sale-customer {
    font-size: 0.85rem;
  }
  .head-link {
    font-size: 0.85rem;
  }
  .mobile-only {
    display: inline;
  }
  .items-card {
    background: none;
    box-shadow: none;
  }
  .items-title {
    padding: var(--space-1) 0 var(--space-2);
  }
  .empty {
    padding: 0 0 var(--space-3);
  }
  .item {
    grid-template-columns: auto minmax(0, 1fr) auto;
    background: var(--surface);
    box-shadow: var(--card-line);
    border: none;
    border-radius: var(--radius);
    padding: var(--space-2) var(--space-1) var(--space-3) var(--space-3);
    margin-bottom: var(--space-3);
  }
  .item-main {
    grid-column: 1 / 3;
  }
  .item-remove {
    grid-column: 3;
    grid-row: 1;
  }
  .item-total {
    grid-column: 2 / -1;
    padding-right: var(--space-2);
    font-size: 1.1rem;
  }
  .item-qty {
    grid-column: 1 / -1;
  }
  .item-panel {
    padding-right: var(--space-2);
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
