<script setup>
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import CustomerDialog from '../components/CustomerDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { addressLine } from '../composables/address.js';
import { ORDER_STATUS, dateTime, document, itemCode, money, quantity as qty, withBrand } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { can, isAdmin } = useSession();
const { id } = defineProps({ id: { type: String, required: true } });
const emit = defineEmits(['cancel']); // fecha a ficha (DetailDialog)
const order = useLoader(() => api.get(`/orders/${id}`));
const { busy, guard } = useBusy();

const canCancel = computed(() => {
  const s = order.data.value?.status;
  return s === 'open' || (s === 'completed' && can('cancel_sale'));
});
const canceling = ref(false);
const reason = ref('');
const error = ref(null);

const cancel = guard(async () => {
  error.value = null;
  try {
    order.data.value = await api.post(`/orders/${id}/cancel`, { reason: reason.value || undefined });
    canceling.value = false;
  } catch (e) {
    error.value = e.fields?.reason ?? e.message;
  }
});

// Excluir (só o admin): a venda some de tudo; a finalizada devolve o estoque.
const deleting = ref(false);
const deleteReason = ref('');
const deleteError = ref(null);
const remove = guard(async () => {
  deleteError.value = null;
  try {
    await api.delete(`/orders/${id}`, { reason: deleteReason.value });
    deleting.value = false;
    emit('cancel');
  } catch (e) {
    deleteError.value = e.fields?.reason ?? e.message;
  }
});

// Trocar o cliente de venda finalizada (cliente errado na notinha): só com a permissão.
const canChangeCustomer = computed(() => order.data.value?.status === 'completed' && can('change_sale_customer'));
const customerOpen = ref(false);
const customerError = ref(null);
async function changeCustomer(customerId) {
  customerError.value = null;
  try {
    order.data.value = await api.patch(`/orders/${id}/customer`, { customer_id: customerId });
    customerOpen.value = false;
  } catch (e) {
    customerError.value = e.fields?.customer_id ?? e.message;
  }
}

const itemMargin = (item) => order.data.value.margin?.items.find((m) => m.item_id === item.id);
</script>

<template>
  <LoadState :loading="order.loading.value && !order.data.value" :error="order.error.value" @retry="order.reload">
    <template v-if="order.data.value">
      <div class="page-header">
        <h2>Venda nº {{ order.data.value.number }} <span class="badge" :class="order.data.value.status">{{ ORDER_STATUS[order.data.value.status] }}</span></h2>
        <div class="actions">
          <RouterLink :to="{ name: 'receipt', params: { id }, query: { format: 'a4' } }" class="button" target="_blank">Notinha A4</RouterLink>
          <RouterLink
            :to="{ name: 'receipt', params: { id }, query: { format: '80mm' } }"
            class="button"
            :class="{ primary: order.data.value.status !== 'open', finish: order.data.value.status !== 'open' }"
            target="_blank"
          >Notinha 80mm</RouterLink>
          <RouterLink v-if="order.data.value.status === 'open'" :to="{ name: 'sale-order', params: { id } }" class="button primary">Continuar a venda</RouterLink>
        </div>
      </div>

      <section class="block-box">
        <dl class="facts">
          <div>
            <dt>Cliente</dt>
            <dd>
              <RouterLink v-if="order.data.value.customer?.id" :to="{ name: 'customer', params: { id: order.data.value.customer.id } }">{{ order.data.value.customer.name }}</RouterLink>
              <template v-else>{{ order.data.value.customer?.name ?? 'Consumidor final' }}</template>
              <template v-if="order.data.value.customer?.address"><br /><small>{{ addressLine(order.data.value.customer.address) }}</small></template>
              <template v-if="order.data.value.customer?.document"><br /><small class="muted num">{{ document(order.data.value.customer.document) }}</small></template>
              <template v-if="order.data.value.customer_changed_at"><br /><small class="muted">Trocado em {{ dateTime(order.data.value.customer_changed_at) }} por {{ order.data.value.customer_changed_by_name }}</small></template>
              <template v-if="canChangeCustomer"><br /><button type="button" class="link" @click="(customerError = null), (customerOpen = true)">Trocar cliente</button></template>
            </dd>
          </div>
          <div><dt>Vendedor</dt><dd>{{ order.data.value.seller }}</dd></div>
          <div><dt>Loja</dt><dd>{{ order.data.value.branch.name }}</dd></div>
          <div><dt>Começada</dt><dd>{{ dateTime(order.data.value.created_at) }}</dd></div>
          <div v-if="order.data.value.completed_at"><dt>Finalizada</dt><dd>{{ dateTime(order.data.value.completed_at) }}</dd></div>
          <div v-if="order.data.value.status === 'canceled'">
            <dt>Cancelada</dt>
            <dd>{{ dateTime(order.data.value.canceled_at) }} por {{ order.data.value.canceled_by_name }}<br /><small class="muted">{{ order.data.value.cancel_reason }}</small></dd>
          </div>
          <div v-if="order.data.value.forced"><dt>Vendida sem estoque</dt><dd>{{ order.data.value.forced_reason }}</dd></div>
        </dl>
      </section>

      <div class="table-scroll">
        <table v-stack="'Produto'">
          <thead>
            <tr>
              <th>Produto</th><th class="right">Qtd.</th><th class="right wide-only">Preço</th><th class="right">Desconto</th><th class="right">Total</th>
              <template v-if="order.data.value.margin"><th class="right wide-only">Custo</th><th class="right">Margem</th></template>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in order.data.value.items" :key="item.id">
              <td>{{ withBrand(item) }}<br /><small class="muted">{{ itemCode(item) }}</small></td>
              <td class="right">{{ qty(item.quantity, item.unit) }}</td>
              <td class="right wide-only">{{ money(item.unit_price) }}</td>
              <td class="right">{{ Number(item.discount) ? money(item.discount) : '' }}</td>
              <td class="right">{{ money(item.total) }}</td>
              <template v-if="order.data.value.margin">
                <td class="right wide-only">{{ itemMargin(item)?.missing_cost ? 'sem custo' : money(itemMargin(item)?.cost) }}</td>
                <td class="right" :class="{ 'negative-value': itemMargin(item)?.margin < 0 }">{{ money(itemMargin(item)?.margin) }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="grid summary">
        <section class="block-box">
          <h3>Totais</h3>
          <dl class="values">
            <dt>Subtotal</dt><dd>{{ money(order.data.value.subtotal) }}</dd>
            <dt>Desconto na venda</dt><dd>{{ money(order.data.value.discount) }}</dd>
            <template v-if="Number(order.data.value.delivery_fee)"><dt>Taxa de entrega</dt><dd>{{ money(order.data.value.delivery_fee) }}</dd></template>
            <dt class="total">Total</dt><dd class="total">{{ money(order.data.value.total) }}</dd>
          </dl>
        </section>
        <section v-if="order.data.value.payments.length" class="block-box">
          <h3>Pagamentos</h3>
          <dl class="values">
            <template v-for="p in order.data.value.payments" :key="p.id">
              <dt>{{ p.method_name }}</dt>
              <dd>{{ money(p.amount) }}</dd>
              <template v-if="Number(p.change)">
                <dt class="sub">Recebido</dt><dd>{{ money(p.amount_received) }}</dd>
                <dt class="sub">Troco</dt><dd>{{ money(p.change) }}</dd>
              </template>
            </template>
          </dl>
        </section>
        <section v-if="order.data.value.margin" class="block-box">
          <h3>Margem</h3>
          <dl class="values">
            <dt>Receita</dt><dd>{{ money(order.data.value.margin.revenue) }}</dd>
            <dt>Custo</dt><dd>{{ money(order.data.value.margin.cost) }}</dd>
            <dt>Taxas de cartão</dt><dd>{{ money(order.data.value.margin.fee) }}</dd>
            <dt class="total">Margem</dt>
            <dd class="total" :class="{ 'negative-value': order.data.value.margin.margin < 0 }">
              {{ money(order.data.value.margin.margin) }}
              <template v-if="order.data.value.margin.margin_percent !== null"> ({{ order.data.value.margin.margin_percent.toLocaleString('pt-BR') }}%)</template>
            </dd>
          </dl>
          <p v-if="order.data.value.margin.missing_cost" class="notice warning">Há item sem custo cadastrado: a margem real é menor do que a mostrada.</p>
        </section>
      </div>

      <!-- Ação rara e destrutiva: no pé da ficha, longe da impressão da notinha. -->
      <div class="destructive-actions">
        <button v-if="canCancel" type="button" class="danger quiet" @click="canceling = true">Cancelar esta venda</button>
        <button v-if="isAdmin" type="button" class="danger quiet" @click="deleting = true">Excluir esta venda</button>
      </div>

      <CustomerDialog
        :open="customerOpen"
        :customer="order.data.value.customer"
        :error="customerError"
        intro="Consumidor final. A notinha passa a sair com o cliente escolhido, e a troca fica registrada com o seu nome."
        @pick="changeCustomer"
        @close="customerOpen = false"
      />

      <AppDialog :open="deleting" title="Excluir esta venda?" @close="deleting = false">
        <form @submit.prevent="remove">
          <p>A venda some das listas, do fechamento de caixa e do painel.<template v-if="order.data.value.status === 'completed'"> Os produtos voltam para o estoque.</template> A exclusão fica registrada com o seu nome.</p>
          <FormField v-slot="f" label="Motivo" :error="deleteError">
            <input :id="f.id" v-model="deleteReason" required :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="dialog-footer">
            <button type="button" @click="deleting = false">Voltar</button>
            <button type="submit" class="danger" :disabled="busy">Excluir a venda</button>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="canceling" title="Cancelar esta venda?" @close="canceling = false">
        <form @submit.prevent="cancel">
          <p v-if="order.data.value.status === 'completed'">Os produtos voltam para o estoque. O cancelamento fica registrado com o seu nome.</p>
          <p v-else>A venda ainda não foi finalizada, então o estoque não muda.</p>
          <FormField v-slot="f" :label="order.data.value.status === 'completed' ? 'Motivo' : 'Motivo (opcional)'" :error="error">
            <input :id="f.id" v-model="reason" :required="order.data.value.status === 'completed'" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="dialog-footer">
            <button type="button" @click="canceling = false">Voltar</button>
            <button type="submit" class="danger" :disabled="busy">Cancelar a venda</button>
          </div>
        </form>
      </AppDialog>
    </template>
  </LoadState>
</template>

<style scoped>
.values .sub {
  padding-left: var(--space-3);
  color: var(--text-muted);
}
.summary {
  align-items: start;
}
.destructive-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.summary h2 {
  font-size: 1rem;
}
</style>
