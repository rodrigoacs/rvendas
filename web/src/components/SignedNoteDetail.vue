<script setup>
// Ficha de uma nota assinada: quanto falta, receber uma parte (ou tudo) e o histórico de recebimentos.
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from './AppDialog.vue';
import FormField from './FormField.vue';
import LoadState from './LoadState.vue';
import { dateTime, decimal, fieldError, money } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { id } = defineProps({ id: { type: String, required: true } });
const emit = defineEmits(['saved']);
const { user, can } = useSession();
const note = useLoader(() => api.get(`/signed-notes/${id}`));
// Recebe no caixa da loja de quem está no balcão; forma que gera outra dívida não serve.
const methods = useLoader(async () =>
  (await api.get(`/payment-methods?branch_id=${user.value.branch_id}`)).filter((m) => m.active && !m.requires_customer));

const form = ref({ amount: '', method: 'cash' });
const error = ref(null);
const saving = ref(false);
async function receive() {
  error.value = null;
  saving.value = true;
  try {
    const amount = form.value.amount === '' ? note.data.value.balance : form.value.amount; // a API lê "30,50"
    note.data.value = await api.post(`/signed-notes/${id}/payments`, { amount, method: form.value.method });
    form.value.amount = '';
    emit('saved', note.data.value);
  } catch (e) {
    error.value = e;
  } finally {
    saving.value = false;
  }
}

const undoing = ref(null);
const undoError = ref(null);
const { busy: undoBusy, guard } = useBusy();
const undo = guard(async () => {
  undoError.value = null;
  try {
    note.data.value = await api.post(`/signed-notes/${id}/payments/${undoing.value.id}/cancel`);
    undoing.value = null;
    emit('saved', note.data.value);
  } catch (e) {
    undoError.value = e.message;
  }
});
const paidOff = computed(() => note.data.value?.balance === 0);
</script>

<template>
  <LoadState :loading="note.loading.value && !note.data.value" :error="note.error.value" @retry="note.reload">
    <template v-if="note.data.value">
      <div class="page-header">
        <h2>Nota da venda nº {{ note.data.value.number }} <span class="badge" :class="paidOff ? 'completed' : 'open'">{{ paidOff ? 'quitada' : 'em aberto' }}</span></h2>
        <div class="actions">
          <RouterLink :to="{ name: 'order', params: { id: note.data.value.order_id } }" class="button">Ver a venda</RouterLink>
        </div>
      </div>

      <section class="block-box">
        <dl class="facts">
          <div><dt>Cliente</dt><dd><RouterLink :to="{ name: 'customer', params: { id: note.data.value.customer_id } }">{{ note.data.value.customer }}</RouterLink></dd></div>
          <div><dt>Venda</dt><dd>{{ dateTime(note.data.value.completed_at) }} · {{ note.data.value.branch }}</dd></div>
          <div><dt>Valor da nota</dt><dd>{{ money(note.data.value.amount) }}</dd></div>
          <div><dt>Já pago</dt><dd>{{ money(note.data.value.paid) }}</dd></div>
          <div><dt>Falta</dt><dd class="due">{{ money(note.data.value.balance) }}</dd></div>
        </dl>
      </section>

      <form v-if="!paidOff" class="block-box receive" @submit.prevent="receive">
        <h3>Receber</h3>
        <div class="grid">
          <FormField v-slot="f" label="Valor" :error="fieldError(error, 'amount')" :hint="`Em branco, recebe tudo (${money(note.data.value.balance)})`">
            <input :id="f.id" v-model="form.amount" inputmode="decimal" :placeholder="decimal(note.data.value.balance)" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <FormField v-slot="f" label="Forma de pagamento" :error="fieldError(error, 'method')">
            <select :id="f.id" v-model="form.method" required :aria-invalid="f.invalid" :aria-describedby="f.describedby">
              <option v-for="m in methods.data.value" :key="m.code" :value="m.code">{{ m.name }}</option>
            </select>
          </FormField>
        </div>
        <p v-if="error && !error.fields" class="error" role="alert">{{ error.message }}</p>
        <div class="dialog-footer">
          <button type="submit" class="primary" :disabled="saving">Receber</button>
        </div>
      </form>

      <section class="block-box">
        <h3>Recebimentos</h3>
        <p v-if="!note.data.value.payments.length" class="muted">Nada recebido ainda.</p>
        <div v-else class="table-scroll">
          <table v-stack="'Valor'">
            <thead><tr><th>Data</th><th>Forma</th><th>Recebido por</th><th class="right">Valor</th><th v-if="can('cancel_sale')"><span class="visually-hidden">Ações</span></th></tr></thead>
            <tbody>
              <tr v-for="p in note.data.value.payments" :key="p.id" :class="{ undone: p.canceled_at }">
                <td>{{ dateTime(p.received_at) }}</td>
                <td>{{ p.method_name }}</td>
                <td>{{ p.user_name }} · {{ p.branch }}</td>
                <td class="right">
                  <template v-if="p.canceled_at"><s>{{ money(p.amount) }}</s><br /><small class="muted">estornado em {{ dateTime(p.canceled_at) }} por {{ p.canceled_by_name }}</small></template>
                  <template v-else>{{ money(p.amount) }}</template>
                </td>
                <td v-if="can('cancel_sale')" class="right">
                  <button v-if="!p.canceled_at" type="button" class="link" @click="undoing = p">Estornar</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <AppDialog :open="!!undoing" title="Estornar este recebimento?" :error="undoError" @close="undoing = null">
        <div v-if="undoing">
          <p>{{ money(undoing.amount) }} em {{ undoing.method_name }}, de {{ dateTime(undoing.received_at) }}, volta a faltar na nota. O estorno fica registrado com o seu nome.</p>
          <div class="dialog-footer">
            <button type="button" @click="undoing = null">Voltar</button>
            <button type="button" class="danger" :disabled="undoBusy" @click="undo">Estornar recebimento</button>
          </div>
        </div>
      </AppDialog>
    </template>
  </LoadState>
</template>

<style scoped>
.due {
  font-weight: 700;
}
.undone td {
  color: var(--text-muted);
}
</style>
