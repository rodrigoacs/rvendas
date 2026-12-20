<script setup>
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import AddressFields from '../components/AddressFields.vue';
import AppDialog from '../components/AppDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { emptyAddress } from '../composables/address.js';
import { ORDER_STATUS, dateTime, document, money, phone, postalCode } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { isAdmin, can } = useSession();
const { id } = defineProps({ id: { type: String, required: true } });
const customer = useLoader(() => api.get(`/customers/${id}`));
// Quanto falta receber nas notas assinadas dele (o operador vê as da própria loja).
const owed = useLoader(() => api.get(`/signed-notes?customer_id=${id}&per_page=1`));
const { busy, guard } = useBusy();

const address = ref(null); // em edição: { id?, ...campos, is_primary }
const addressError = ref(null);

function editAddress(current) {
  addressError.value = null;
  const fields = Object.keys(emptyAddress());
  address.value = current
    ? { id: current.id, ...Object.fromEntries(fields.map((k) => [k, current[k] ?? ''])), is_primary: current.is_primary }
    : { ...emptyAddress(), is_primary: !customer.data.value.addresses.length };
}

const saveAddress = guard(async () => {
  addressError.value = null;
  const { id: addressId, ...fields } = address.value;
  const body = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === '' ? null : v]));
  try {
    if (addressId) await api.patch(`/customers/${id}/addresses/${addressId}`, body);
    else await api.post(`/customers/${id}/addresses`, body);
    address.value = null;
    await customer.reload();
  } catch (x) {
    addressError.value = x;
  }
});

const notice = ref(null);
async function removeAddress(a) {
  try {
    await api.delete(`/customers/${id}/addresses/${a.id}`);
    await customer.reload();
  } catch (x) {
    notice.value = x.message;
  }
}

const anonymizing = ref(false);
const confirmation = ref('');
const anonymizeError = ref('');
// Confere o nome sem exigir maiúsculas, acentos e espaços iguais: o que importa é a pessoa ter lido.
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();
const confirmed = computed(() => plain(confirmation.value) === plain(customer.data.value?.name ?? ''));
const anonymize = guard(async () => {
  anonymizeError.value = '';
  try {
    await api.post(`/customers/${id}/anonymize`, {});
    anonymizing.value = false;
    await customer.reload();
  } catch (x) {
    anonymizeError.value = x.message;
  }
});
</script>

<template>
  <LoadState :loading="customer.loading.value && !customer.data.value" :error="customer.error.value" @retry="customer.reload">
    <template v-if="customer.data.value">
      <div class="page-header">
        <h2>{{ customer.data.value.name }} <span v-if="!customer.data.value.active" class="badge canceled">inativo</span></h2>
        <RouterLink v-if="!customer.data.value.anonymized_at" :to="{ name: 'customer-edit', params: { id } }" class="button primary">Editar dados</RouterLink>
      </div>
      <p v-if="notice" class="notice error" role="alert">{{ notice }}</p>
      <p v-if="customer.data.value.anonymized_at" class="notice warning">
        Cliente anonimizado em {{ dateTime(customer.data.value.anonymized_at) }}. Os dados pessoais foram apagados; as vendas continuam no histórico.
      </p>

      <section class="block">
        <dl class="facts">
          <div v-if="owed.data.value?.total">
            <dt>Deve em notas assinadas</dt>
            <dd><strong>{{ money(owed.data.value.balance) }}</strong> · <RouterLink :to="{ name: 'signed-notes', query: { q: customer.data.value.name } }">{{ owed.data.value.total }} {{ owed.data.value.total === 1 ? 'nota em aberto' : 'notas em aberto' }}</RouterLink></dd>
          </div>
          <div><dt>{{ customer.data.value.type === 'PF' ? 'CPF' : 'CNPJ' }}</dt><dd>{{ document(customer.data.value.document) || 'não informado' }}</dd></div>
          <div v-if="customer.data.value.trade_name"><dt>Nome fantasia</dt><dd>{{ customer.data.value.trade_name }}</dd></div>
          <div v-if="customer.data.value.state_registration"><dt>Inscrição estadual</dt><dd>{{ customer.data.value.state_registration }}</dd></div>
          <div><dt>Celular</dt><dd>{{ phone(customer.data.value.mobile) || 'não informado' }}</dd></div>
          <div v-if="customer.data.value.phone"><dt>Telefone</dt><dd>{{ phone(customer.data.value.phone) }}</dd></div>
          <div><dt>E-mail</dt><dd>{{ customer.data.value.email || 'não informado' }}</dd></div>
          <div><dt>Ofertas</dt><dd>{{ customer.data.value.marketing_opt_in ? `Autorizou em ${dateTime(customer.data.value.marketing_opt_in_at)}` : 'Não autorizou' }}</dd></div>
          <div v-if="customer.data.value.notes" class="wide"><dt>Observações</dt><dd>{{ customer.data.value.notes }}</dd></div>
        </dl>
      </section>

      <section>
        <div class="page-header">
          <h3>Endereços</h3>
          <button v-if="!customer.data.value.anonymized_at" type="button" @click="editAddress()">Adicionar endereço</button>
        </div>
        <div v-if="!customer.data.value.addresses.length" class="notice warning">
          <p>Nenhum endereço cadastrado. O endereço sai na notinha e é o que a loja usa para entregar material.</p>
        </div>
        <div v-else class="table-scroll">
          <table v-stack="'Endereço'">
            <thead><tr><th>Endereço</th><th class="wide-only">Bairro e cidade</th><th class="wide-only">CEP</th><th><span class="visually-hidden">Ações</span></th></tr></thead>
            <tbody>
              <tr v-for="a in customer.data.value.addresses" :key="a.id">
                <td>
                  {{ a.street }}<template v-if="a.number">, {{ a.number }}</template><template v-if="a.complement"> ({{ a.complement }})</template>
                  <span v-if="a.is_primary" class="badge open">principal</span>
                  <template v-if="a.reference"><br /><small class="muted">Referência: {{ a.reference }}</small></template>
                </td>
                <td class="wide-only">{{ [a.district, `${a.city}/${a.state}`].filter(Boolean).join(' · ') }}</td>
                <td class="wide-only num">{{ postalCode(a.postal_code) }}</td>
                <td class="right">
                  <button type="button" class="link" :aria-label="`Editar ${a.street}`" @click="editAddress(a)">Editar</button>
                  <button type="button" class="link" :aria-label="`Remover ${a.street}`" @click="removeAddress(a)">Remover</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div class="page-header">
          <h3>Últimas compras</h3>
          <RouterLink v-if="can('view_analytics')" :to="{ name: 'performance', query: { customer_id: id, from: 'all' } }">Ver compras no Desempenho</RouterLink>
        </div>
        <p v-if="!customer.data.value.recent_orders.length" class="block muted">Este cliente ainda não comprou.</p>
        <div v-else class="table-scroll">
          <table v-stack>
            <thead><tr><th>Nº</th><th>Data</th><th>Situação</th><th class="right">Total</th></tr></thead>
            <tbody>
              <tr v-for="o in customer.data.value.recent_orders" :key="o.id">
                <td><RouterLink :to="{ name: 'order', params: { id: o.id } }">{{ o.number }}</RouterLink></td>
                <td>{{ dateTime(o.completed_at ?? o.created_at) }}</td>
                <td><span class="badge" :class="o.status">{{ ORDER_STATUS[o.status] }}</span></td>
                <td class="right">{{ money(o.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Ações raras e definitivas ficam longe do Editar. -->
      <section v-if="isAdmin && !customer.data.value.anonymized_at" class="block lgpd">
        <h3>Dados pessoais (LGPD)</h3>
        <p class="muted">Quando o cliente pede uma cópia dos dados dele, exporte. Quando pede a exclusão, anonimize: apaga os dados pessoais e mantém as vendas.</p>
        <div class="actions">
          <a :href="`/api/customers/${id}/export`" class="button" download>Exportar dados</a>
          <button type="button" class="danger" @click="(confirmation = ''), (anonymizeError = ''), (anonymizing = true)">Anonimizar cliente</button>
        </div>
      </section>

      <AppDialog :open="!!address" :title="address?.id ? 'Editar endereço' : 'Adicionar endereço'" :error="addressError" @close="address = null">
        <form v-if="address" novalidate @submit.prevent="saveAddress">
          <AddressFields :address="address" :error="addressError" />
          <label class="check"><input v-model="address.is_primary" type="checkbox" /> Endereço principal (sai na notinha)</label>
          <div class="dialog-footer">
            <button type="button" @click="address = null">Cancelar</button>
            <button type="submit" class="primary" :disabled="busy">Salvar endereço</button>
          </div>
        </form>
      </AppDialog>

      <AppDialog :open="anonymizing" title="Anonimizar este cliente?" :error="anonymizeError" @close="anonymizing = false">
        <form @submit.prevent="anonymize">
          <p>Apaga nome, documento, contatos e endereços de forma definitiva. As vendas continuam no histórico, sem os dados pessoais.</p>
          <FormField v-slot="f" :label="`Para confirmar, digite o nome: ${customer.data.value.name}`">
            <input :id="f.id" v-model="confirmation" autocomplete="off" />
          </FormField>
          <div class="dialog-footer">
            <button type="button" @click="anonymizing = false">Voltar</button>
            <button type="submit" class="danger" :disabled="busy || !confirmed">Anonimizar cliente</button>
          </div>
        </form>
      </AppDialog>
    </template>
  </LoadState>
</template>

<style scoped>
.lgpd {
  margin-top: var(--space-4);
}
</style>
