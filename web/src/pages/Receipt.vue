<script setup>
// Notinha de balcão: não é documento fiscal. Mostra só o que o cliente pode ver (nunca custo ou margem).
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/client.js';
import LoadState from '../components/LoadState.vue';
import { addressLine } from '../composables/address.js';
import { dateTime, document as formatDocument, itemCode, money, phone, quantity as qty, withBrand } from '../composables/format.js';
import { agentStatus, printText } from '../composables/printAgent.js';
import { RECEIPT_TITLES as TITLES, receiptText } from '../composables/receiptText.js';
import { useLoader } from '../composables/useLoader.js';

const route = useRoute();
const loader = useLoader(async () => {
  const [order, company] = await Promise.all([api.get(`/orders/${route.params.id}`), api.get('/store')]);
  // O que a loja da venda preencheu vale no lugar do que está na empresa.
  const own = ['legal_name', 'cnpj', 'receipt_footer', 'receipt_format'].filter((k) => order.branch?.[k]);
  return { order, store: { ...company, ...Object.fromEntries(own.map((k) => [k, order.branch[k]])) } };
});

const format = computed(() => (['80mm', 'a4'].includes(route.query.format) ? route.query.format : loader.data.value?.store.receipt_format ?? '80mm'));
const print = () => window.print();

// PDF baixado direto, sem a janela de impressão: a notinha vira imagem e vai para páginas do
// tamanho do papel (A4, ou 80mm com a altura da notinha). Nome: data da venda e cliente.
const savingPdf = ref(false);
const pdfError = ref('');
async function savePdf() {
  savingPdf.value = true;
  pdfError.value = '';
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);
    const a4 = format.value === 'a4';
    const [pageW, margin] = a4 ? [210, 10] : [80, 4];
    const width = pageW - 2 * margin;
    const canvas = await html2canvas(document.querySelector('.receipt'), {
      scale: 3,
      backgroundColor: '#fff',
      // Como no papel: sem a borda e o recuo da tela, na largura útil da folha.
      onclone: (_doc, el) => Object.assign(el.style, { border: 'none', padding: '0', margin: '0', width: `${width}mm` }),
    });
    const mmPerPx = width / canvas.width;
    const pageH = a4 ? 297 : canvas.height * mmPerPx + 2 * margin;
    const slicePx = Math.floor((pageH - 2 * margin) / mmPerPx);
    const pdf = new jsPDF({ unit: 'mm', format: [pageW, pageH] });
    for (let top = 0; top < canvas.height; top += slicePx) {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = Math.min(slicePx, canvas.height - top);
      slice.getContext('2d').drawImage(canvas, 0, -top);
      if (top) pdf.addPage([pageW, pageH]);
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, width, slice.height * mmPerPx);
    }
    const { order } = loader.data.value;
    const day = new Date(order.completed_at ?? order.created_at).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const customer = (order.customer?.name ?? 'Consumidor').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
    pdf.save(`${day}-${customer}.pdf`);
  } catch (e) {
    pdfError.value = `Não deu para gerar o PDF: ${e.message}`;
  } finally {
    savingPdf.value = false;
  }
}

// Térmica pelo programa de impressão do caixa (texto puro, como o sistema antigo).
const agent = useLoader(agentStatus);
const sending = ref(false);
const agentMessage = ref('');
async function printThermal() {
  sending.value = true;
  agentMessage.value = '';
  try {
    await printText(receiptText(loader.data.value, agent.data.value.columns));
    agentMessage.value = 'Notinha enviada para a impressora.';
  } catch (err) {
    agentMessage.value = `Não foi possível imprimir: ${err.message}`;
  } finally {
    sending.value = false;
  }
}

// O tamanho do papel só pode ir num @page global; troca junto com o formato.
// A térmica é um rolo: a página tem 80mm e a altura da notinha. "size: 80mm auto" é inválido e o
// Chrome caía na folha A4/Carta, que o driver da térmica encolhe ou imprime em branco.
const pageStyle = document.createElement('style');
document.head.append(pageStyle);
const MM_PER_PX = 25.4 / 96;
function fitPage() {
  const receipt = document.querySelector('.receipt');
  // A4 em pé, no tamanho real: venda comprida continua na folha seguinte em vez de encolher.
  if (format.value === 'a4') {
    pageStyle.textContent = '@page { size: A4 portrait; margin: 10mm; }';
    return;
  }
  let height = 297;
  if (receipt) {
    // Mede como sai no papel: 72mm úteis (80mm menos as margens) e sem o recuo da tela.
    const { width, padding } = receipt.style;
    Object.assign(receipt.style, { width: '72mm', padding: '0' });
    // Folga: na impressão o Chrome abre espaço entre linhas da tabela; sobra no máximo uns 2cm de rolo.
    height = Math.ceil(receipt.scrollHeight * MM_PER_PX * 1.1) + 10;
    Object.assign(receipt.style, { width, padding });
  }
  pageStyle.textContent = `@page { size: 80mm ${height}mm; margin: 2mm 4mm; }`;
}
watch([format, () => loader.data.value], fitPage, { flush: 'post', immediate: true });
// Ctrl+P também passa por aqui, com a notinha já desenhada.
window.addEventListener('beforeprint', fitPage);
onBeforeUnmount(() => {
  pageStyle.remove();
  window.removeEventListener('beforeprint', fitPage);
});

const branch = computed(() => loader.data.value?.order.branch ?? {});
const address = computed(() => addressLine(loader.data.value?.order.customer?.address));
</script>

<template>
  <div class="print-bar">
    <button v-if="agent.data.value" type="button" class="primary" :disabled="sending || !loader.data.value" @click="printThermal">
      {{ sending ? 'Imprimindo…' : 'Imprimir na térmica' }}
    </button>
    <button type="button" :class="{ primary: !agent.data.value }" @click="print">{{ agent.data.value ? 'Imprimir pelo navegador' : 'Imprimir' }}</button>
    <button type="button" :disabled="!loader.data.value || savingPdf" @click="savePdf">{{ savingPdf ? 'Gerando PDF…' : 'Salvar como PDF' }}</button>
    <RouterLink :to="{ name: 'receipt', query: { format: format === 'a4' ? '80mm' : 'a4' } }" class="button" replace>
      Trocar para {{ format === 'a4' ? 'térmica 80mm' : 'folha A4' }}
    </RouterLink>
    <RouterLink v-if="loader.data.value" :to="{ name: 'order', params: { id: route.params.id } }" class="button">Voltar para a venda</RouterLink>
    <p v-if="pdfError" class="agent" role="alert">{{ pdfError }}</p>
    <p v-if="agentMessage" class="agent" role="status">{{ agentMessage }}</p>
    <p v-else-if="!agent.loading.value && !agent.data.value && format === '80mm'" class="agent">
      Para imprimir na térmica como no sistema antigo, instale o programa de impressão neste computador:
      <a href="/print-agent.ps1" download>baixe o arquivo</a>, clique nele com o botão direito e escolha
      "Executar com o PowerShell".
      <button type="button" class="link" @click="agent.reload">Já instalei</button>
    </p>
  </div>

  <LoadState :loading="loader.loading.value" :error="loader.error.value" @retry="loader.reload">
    <article v-if="loader.data.value" class="receipt" :class="`f-${format}`">
      <p class="not-fiscal">NÃO É DOCUMENTO FISCAL</p>

      <header class="store">
        <img v-if="loader.data.value.store.logo" class="logo" :src="loader.data.value.store.logo" :alt="`Logo de ${loader.data.value.store.trade_name}`" />
        <h1>{{ loader.data.value.store.trade_name }}</h1>
        <p v-if="loader.data.value.store.legal_name">{{ loader.data.value.store.legal_name }}</p>
        <p v-if="loader.data.value.store.cnpj">CNPJ {{ formatDocument(loader.data.value.store.cnpj) }}</p>
        <!-- Endereço e telefone são da loja onde a venda foi feita. -->
        <p v-if="branch.address">{{ branch.address }}</p>
        <p v-if="branch.phone || branch.whatsapp">
          {{ [phone(branch.phone), branch.whatsapp && `WhatsApp ${phone(branch.whatsapp)}`].filter(Boolean).join(' · ') }}
        </p>
      </header>

      <h2 class="title">{{ TITLES[loader.data.value.order.status] }} Nº {{ loader.data.value.order.number }}</h2>
      <p class="meta">
        {{ dateTime(loader.data.value.order.completed_at ?? loader.data.value.order.created_at) }} · Vendedor: {{ loader.data.value.order.seller }}
      </p>
      <p v-if="loader.data.value.order.status === 'open'" class="meta">Valores sujeitos a alteração até a finalização da venda.</p>

      <section v-if="loader.data.value.order.customer" class="customer">
        <p><strong>Cliente:</strong> {{ loader.data.value.order.customer.name }}</p>
        <p v-if="loader.data.value.order.customer.document">{{ loader.data.value.order.customer.type === 'PF' ? 'CPF' : 'CNPJ' }} {{ formatDocument(loader.data.value.order.customer.document) }}</p>
        <p v-if="address">{{ address }}</p>
        <p v-if="loader.data.value.order.customer.mobile || loader.data.value.order.customer.phone">Tel. {{ loader.data.value.order.customer.mobile || loader.data.value.order.customer.phone }}</p>
      </section>

      <table class="items">
        <thead>
          <tr><th>Produto</th><th class="r">Qtd.</th><th class="r">Unit.</th><th class="r">Total</th></tr>
        </thead>
        <tbody>
          <template v-for="item in loader.data.value.order.items" :key="item.id">
            <tr>
              <td>{{ withBrand(item) }}<span class="sku">{{ itemCode(item) }}</span></td>
              <td class="r">{{ qty(item.quantity, item.unit) }}</td>
              <td class="r">{{ money(item.unit_price) }}</td>
              <td class="r">{{ money(item.total) }}</td>
            </tr>
            <tr v-if="Number(item.discount)" class="item-discount"><td colspan="4">Desconto no item: -{{ money(item.discount) }}</td></tr>
          </template>
        </tbody>
      </table>

      <dl class="totals">
        <dt>Subtotal</dt><dd>{{ money(loader.data.value.order.subtotal) }}</dd>
        <template v-if="Number(loader.data.value.order.discount)"><dt>Desconto</dt><dd>-{{ money(loader.data.value.order.discount) }}</dd></template>
        <template v-if="Number(loader.data.value.order.delivery_fee)"><dt>Taxa de entrega</dt><dd>{{ money(loader.data.value.order.delivery_fee) }}</dd></template>
        <dt class="total">TOTAL</dt><dd class="total">{{ money(loader.data.value.order.total) }}</dd>
        <template v-for="p in loader.data.value.order.payments" :key="p.id">
          <dt>{{ p.method_name }}</dt><dd>{{ money(p.amount) }}</dd>
          <template v-if="Number(p.change)"><dt>Recebido / troco</dt><dd>{{ money(p.amount_received) }} / {{ money(p.change) }}</dd></template>
        </template>
      </dl>

      <p v-if="loader.data.value.order.notes" class="notes">{{ loader.data.value.order.notes }}</p>
      <p v-if="loader.data.value.order.status === 'canceled'" class="notes">Venda cancelada em {{ dateTime(loader.data.value.order.canceled_at) }}.</p>
      <p v-if="loader.data.value.store.receipt_footer" class="footer">{{ loader.data.value.store.receipt_footer }}</p>

      <p class="not-fiscal">NÃO É DOCUMENTO FISCAL</p>
    </article>
  </LoadState>
</template>

<style scoped>
.agent {
  flex-basis: 100%;
  margin: 0;
}
/* Papel: preto no branco, sem cor da marca. Térmica imprime só preto e a A4 sai em impressora comum. */
.receipt {
  background: #fff;
  color: #000;
  margin: var(--space-3) auto;
  padding: var(--space-3);
  border: 1px solid var(--border-light);
}
.receipt p {
  margin: 0;
}
.f-80mm {
  width: 80mm;
  max-width: 100%;
  font-size: 12px;
  line-height: 1.3;
  padding: 3mm;
}
/* A4 compacta: a empresa à esquerda e o número da venda à direita, numa faixa só, para a venda
   comum caber no alto da folha. */
.f-a4 {
  width: 210mm;
  max-width: 100%;
  font-size: 11px;
  line-height: 1.25;
  padding: 7mm;
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 6mm;
}
.f-a4 > * {
  grid-column: 1 / -1;
}
.f-a4 > .store {
  grid-column: 1;
  grid-row: 2 / span 3;
  text-align: left;
  margin: 0;
}
.f-a4 > .title,
.f-a4 > .meta {
  grid-column: 2;
  text-align: right;
}
.f-a4 > .title {
  border: none;
  margin: 0;
  padding: 0;
}
.f-a4 > .customer {
  border-top: 1px dashed #000;
  padding-top: 4px;
  margin-top: 6px;
}
.f-a4 > .totals {
  justify-self: end;
  width: 50%;
}
.f-a4 > .not-fiscal {
  font-size: 0.9em;
}
.f-a4 .sku {
  display: inline;
  margin-left: 6px;
}
.not-fiscal {
  text-align: center;
  font-weight: 800;
  border: 2px solid #000;
  padding: 2px;
  margin: 0 0 8px !important;
}
.receipt > .not-fiscal:last-child {
  margin: 10px 0 0 !important;
}
.store {
  text-align: center;
  margin-bottom: 8px;
}
/* Altura fixa: a notinha não pula quando a imagem carrega, e logo largo ou alto cabe igual. */
.logo {
  display: block;
  height: 16mm;
  max-width: 100%;
  object-fit: contain;
  margin: 0 auto 4px;
}
.f-a4 .logo {
  margin-left: 0;
  object-position: left;
}
.store h1 {
  font-size: 1.35em;
  margin: 0;
}
.title {
  font-size: 1.15em;
  text-align: center;
  border-top: 1px dashed #000;
  border-bottom: 1px dashed #000;
  padding: 4px 0;
  margin: 8px 0 4px;
}
.meta {
  text-align: center;
  font-size: 0.92em;
}
.customer {
  margin: 8px 0;
  padding-bottom: 6px;
  border-bottom: 1px dashed #000;
}
.items {
  width: 100%;
  border-collapse: collapse;
  margin: 6px 0;
  font-size: 1em;
}
.items th,
.items td {
  height: auto; /* a altura de toque das tabelas da tela não vai para o papel */
  padding: 2px 0;
  border: none;
  color: #000;
  background: none;
  vertical-align: top;
}
.items th {
  border-bottom: 1px solid #000;
  font-size: 0.9em;
}
.items .r {
  text-align: right;
  padding-left: 6px;
  white-space: nowrap;
}
.sku {
  display: block;
  font-size: 0.85em;
}
.item-discount td {
  font-size: 0.9em;
  padding-top: 0;
}
.totals {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 1px 8px;
  border-top: 1px dashed #000;
  padding-top: 4px;
  margin: 0;
}
.totals dd {
  margin: 0;
  text-align: right;
}
.totals .total {
  font-weight: 800;
  font-size: 1.25em;
}
.notes,
.footer {
  margin-top: 8px !important;
  white-space: pre-line;
}
.footer {
  text-align: center;
}
@media print {
  .receipt {
    margin: 0;
    border: none;
    padding: 0;
    width: auto;
  }
}
</style>

