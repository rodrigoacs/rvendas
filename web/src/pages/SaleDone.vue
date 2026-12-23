<script setup>
// Fim da venda: o troco em destaque e o caminho para a próxima. O leitor de código continua
// valendo: o código lido abre a próxima venda já com o item. Imprimir é só Ctrl+P ou clique, nunca
// Enter, porque o leitor manda Enter depois de cada código (Fase 6 em docs/ux-leis.md).
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppNotice from '../components/AppNotice.vue';
import Kbd from '../components/Kbd.vue';
import LoadState from '../components/LoadState.vue';
import StartSaleField from '../components/StartSaleField.vue';
import { money } from '../composables/format.js';
import { agentStatus, printText } from '../composables/printAgent.js';
import { loadReceipt } from '../composables/receipt.js';
import { receiptText } from '../composables/receiptText.js';
import { useLoader } from '../composables/useLoader.js';
import { useShortcuts } from '../composables/useShortcuts.js';

const route = useRoute();
const router = useRouter();
const id = route.params.id;
const sale = useLoader(() => loadReceipt(id), { immediate: false });
const agent = useLoader(agentStatus, { immediate: false });

const order = computed(() => sale.data.value?.order);
const change = computed(() => order.value?.payments.reduce((t, p) => t + Number(p.change || 0), 0) ?? 0);
const received = computed(() => order.value?.payments.reduce((t, p) => t + Number(p.amount_received || p.amount), 0) ?? 0);
const methods = computed(() => order.value?.payments.map((p) => p.method_name).join(' + '));
const format = computed(() => sale.data.value?.store.receipt_format ?? '80mm');
const other = computed(() => (format.value === 'a4' ? '80mm' : 'a4'));
const NAMES = { '80mm': '80mm', a4: 'A4' };

// A térmica com o programa de impressão recebe o texto direto; sem ele, ou em A4, abre a notinha.
const printing = ref(false);
const printed = ref(false);
const printError = ref('');
const viaAgent = computed(() => format.value === '80mm' && !!agent.data.value);
async function print() {
  if (printing.value || !sale.data.value) return;
  if (!viaAgent.value) {
    window.open(router.resolve({ name: 'receipt', params: { id }, query: { format: format.value } }).href, '_blank');
    return;
  }
  printing.value = true;
  printError.value = '';
  try {
    await printText(receiptText(sale.data.value, agent.data.value.columns));
    printed.value = true;
    sessionStorage.setItem(`rv_printed_${id}`, '1'); // a faixa da Nova venda diz "notinha impressa"
  } catch (e) {
    printError.value = `Não foi possível imprimir: ${e.message}`;
  } finally {
    printing.value = false;
  }
}

// D4: com a impressão automática ligada, a notinha sai uma vez só (recarregar a tela não reimprime).
onMounted(async () => {
  await Promise.all([sale.reload(), agent.reload()]);
  const key = `rv_printed_${id}`;
  if (sale.data.value?.store.auto_print && viaAgent.value && !sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    await print();
  }
});

const next = ref(null);
const newSale = () => router.push({ name: 'sale', query: { done: id } });
useShortcuts({ print, clear: newSale, product: () => next.value?.focus() });
</script>

<template>
  <LoadState :loading="sale.loading.value" :error="sale.error.value" @retry="sale.reload">
    <template v-if="order">
      <section class="done block-box" aria-labelledby="done-title">
        <span class="done-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
        <h1 id="done-title">Venda nº {{ order.number }} finalizada</h1>
        <p v-if="change" class="change num"><span>Troco</span> {{ money(change) }}</p>
        <p v-else class="change none">Sem troco</p>
        <p class="paid muted num">
          Total {{ money(order.total) }} · recebido {{ money(received) }} em {{ methods }}
        </p>

        <div class="actions">
          <UButton v-bind="printed ? {} : { color: 'finish', variant: 'solid' }" :disabled="printing" @click="print">
            <Kbd action="print" />
            {{ printing ? 'Imprimindo...' : printed ? 'Imprimir de novo' : `Imprimir notinha ${NAMES[format]}` }}
          </UButton>
          <UButton @click="newSale"><Kbd action="clear" /> Nova venda</UButton>
        </div>
        <p class="links">
          <RouterLink :to="{ name: 'receipt', params: { id }, query: { format: other } }" target="_blank">Notinha {{ NAMES[other] }}</RouterLink>
          <span aria-hidden="true">·</span>
          <RouterLink :to="{ name: 'order', params: { id } }">Ver detalhes</RouterLink>
        </p>

        <!-- Se a notinha saiu e se o programa de impressão respondeu (a térmica fica no Windows do caixa). -->
        <AppNotice v-if="printError" type="error" role="alert">{{ printError }}</AppNotice>
        <p v-else-if="printed" class="printer ok" role="status"><span class="dot" aria-hidden="true"></span>Notinha impressa</p>
        <p v-else-if="viaAgent" class="printer ok"><span class="dot" aria-hidden="true"></span>Impressora do balcão pronta</p>
        <p v-else-if="format === '80mm' && !agent.loading.value" class="printer no-agent">
          <span class="dot" aria-hidden="true"></span>O programa de impressão não respondeu: a notinha abre numa aba
        </p>

        <!-- O leitor manda Enter depois do código: por isso a próxima venda começa por este campo, e
             nunca por uma tecla solta (docs/ux-leis.md, Fase 6). -->
        <div class="next">
          <StartSaleField ref="next" label="Próxima venda" hide-label placeholder="Próxima venda: leia o código do produto" @empty="newSale" />
        </div>
      </section>
    </template>
  </LoadState>
</template>

<style scoped>
/* O troco é o maior texto da tela: é o que o operador fala em voz alta para o cliente. */
.done {
  max-width: 44rem;
  margin: clamp(var(--space-3), 8vh, 7rem) auto var(--space-3);
  padding: var(--space-5) var(--space-4) var(--space-4);
  text-align: center;
}
.done-badge {
  display: grid;
  place-items: center;
  width: 3.25rem;
  height: 3.25rem;
  margin: 0 auto var(--space-3);
  border-radius: 50%;
  background: var(--ok-bg);
}
.done-badge svg {
  width: 1.5rem;
  height: 1.5rem;
  fill: none;
  stroke: var(--ok);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.done h1 {
  margin: 0 0 var(--space-4);
  font-size: 1.15rem;
  font-weight: 600;
}
.change {
  margin: 0;
  font-size: clamp(2.8rem, 10vw, 4.25rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.05;
}
.change.none {
  font-size: 2rem;
}
.change span {
  display: block;
  margin-bottom: var(--space-1);
  font-size: 1rem;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--text-muted);
}
.paid {
  margin: var(--space-2) 0 var(--space-4);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
}
.actions button {
  min-height: 56px;
  padding: 0 var(--space-4);
  font-size: 1.05rem;
  gap: var(--space-2);
}
.links {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-2) 0 0;
  color: var(--text-muted);
}
.links a {
  display: inline-flex;
  align-items: center;
  min-height: var(--target);
}
.printer {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: 0.85rem;
  color: var(--text-muted);
}
.dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--border);
}
.printer.ok .dot {
  background: var(--ok);
}
/* O programa de impressão roda no Windows do caixa; no celular o aviso só atrapalha. */
@media (pointer: coarse) {
  .no-agent {
    display: none;
  }
}
.next {
  max-width: 28rem;
  margin: var(--space-4) auto 0;
  padding-top: var(--space-3);
  border-top: 0.5px solid var(--border-light);
  text-align: left;
}
@media (max-width: 480px) {
  .actions button {
    width: 100%;
  }
}
</style>
