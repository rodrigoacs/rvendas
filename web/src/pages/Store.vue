<script setup>
import { ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { fieldError as e, phone } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const FIELDS = ['trade_name', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format'];
const form = ref({});
const store = useLoader(async () => {
  const s = await api.get('/store');
  form.value = Object.fromEntries(FIELDS.map((k) => [k, s[k] ?? '']));
  return s;
});
const error = ref(null);
const ok = ref(false);
async function save() {
  error.value = null;
  ok.value = false;
  try {
    await api.patch('/store', Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v])));
    ok.value = true;
  } catch (x) {
    error.value = x;
  }
}

// Lojas (frentes de venda): cada uma com o endereço e o telefone que saem na notinha dela.
const branches = useLoader(() => api.get('/branches'));
const branch = ref(null); // em edição: { id?, name, address, phone, whatsapp }
const branchError = ref(null);
function editBranch(b) {
  branchError.value = null;
  branch.value = { id: b?.id, name: b?.name ?? '', address: b?.address ?? '', phone: b?.phone ?? '', whatsapp: b?.whatsapp ?? '' };
}
async function saveBranch() {
  branchError.value = null;
  const { id, ...fields } = branch.value;
  const body = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === '' ? null : v]));
  try {
    if (id) await api.patch(`/branches/${id}`, body);
    else await api.post('/branches', body);
    branch.value = null;
    branches.reload();
  } catch (x) {
    branchError.value = x;
  }
}

const methods = useLoader(() => api.get('/payment-methods'));
const methodError = ref({});
const savedMethod = ref('');
async function saveMethod(m) {
  methodError.value = {};
  savedMethod.value = '';
  try {
    await api.patch(`/payment-methods/${m.code}`, { name: m.name, fee_percent: m.fee_percent, active: m.active });
    savedMethod.value = m.code;
  } catch (x) {
    methodError.value = { [m.code]: x.fields ? Object.values(x.fields).join(' ') : x.message };
  }
}
</script>

<template>
  <h1>Empresa e lojas</h1>
  <LoadState :loading="store.loading.value" :error="store.error.value" @retry="store.reload">
    <form class="block form" novalidate @submit.prevent="save">
      <h2>Empresa</h2>
      <p class="muted">Saem na notinha de todas as lojas.</p>
      <p v-if="ok" class="notice ok" role="status">Dados da empresa salvos.</p>
      <p v-if="error && !error.fields" class="notice error" role="alert">{{ error.message }}</p>
      <div class="grid">
        <FormField v-slot="f" label="Nome fantasia" :error="e(error, 'trade_name')"><input :id="f.id" v-model="form.trade_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="Razão social" :error="e(error, 'legal_name')"><input :id="f.id" v-model="form.legal_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="CNPJ" :error="e(error, 'cnpj')"><input :id="f.id" v-model="form.cnpj" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <div class="grid">
        <FormField v-slot="f" label="Formato padrão da notinha">
          <select :id="f.id" v-model="form.receipt_format"><option value="80mm">Impressora térmica 80mm</option><option value="a4">Folha A4</option></select>
        </FormField>
      </div>
      <FormField v-slot="f" label="Rodapé da notinha" hint="Ex.: troca em até 7 dias com a notinha." :error="e(error, 'receipt_footer')">
        <textarea :id="f.id" v-model="form.receipt_footer" :aria-describedby="f.describedby" />
      </FormField>
      <div class="action-bar">
        <button type="submit" class="primary">Salvar dados da empresa</button>
      </div>
    </form>
  </LoadState>

  <div class="page-header">
    <h2>Lojas</h2>
    <button type="button" @click="editBranch()">Adicionar loja</button>
  </div>
  <p class="muted">O estoque é um só para todas. Cada venda sai na notinha com o endereço e o telefone da loja onde foi feita.</p>
  <LoadState :loading="branches.loading.value" :error="branches.error.value" @retry="branches.reload">
    <div class="table-scroll">
      <table v-stack="'Loja'">
        <thead><tr><th>Loja</th><th class="wide-only">Endereço</th><th class="wide-only">Telefone</th><th><span class="visually-hidden">Editar</span></th></tr></thead>
        <tbody>
          <tr v-for="b in branches.data.value" :key="b.id">
            <td><strong>{{ b.name }}</strong></td>
            <td class="wide-only" :class="{ muted: !b.address }">{{ b.address || 'Sem endereço' }}</td>
            <td class="wide-only num">{{ phone(b.phone) }}<small v-if="b.whatsapp" class="muted"><br />WhatsApp {{ phone(b.whatsapp) }}</small></td>
            <td class="right"><button type="button" class="link" :aria-label="`Editar ${b.name}`" @click="editBranch(b)">Editar</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <AppDialog :open="!!branch" :title="branch?.id ? `Editar ${branch.name}` : 'Adicionar loja'" @close="branch = null">
    <form v-if="branch" novalidate @submit.prevent="saveBranch">
      <p v-if="branchError && !branchError.fields" class="notice error" role="alert">{{ branchError.message }}</p>
      <FormField v-slot="f" label="Nome da loja" hint="Como a equipe chama a loja. Ex.: Centro." :error="e(branchError, 'name')">
        <input :id="f.id" v-model="branch.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <FormField v-slot="f" label="Endereço" :error="e(branchError, 'address')">
        <input :id="f.id" v-model="branch.address" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <div class="grid">
        <FormField v-slot="f" label="Telefone" :error="e(branchError, 'phone')"><input :id="f.id" v-model="branch.phone" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="WhatsApp" :error="e(branchError, 'whatsapp')"><input :id="f.id" v-model="branch.whatsapp" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <div class="dialog-footer">
        <button type="button" @click="branch = null">Cancelar</button>
        <button type="submit" class="primary">Salvar loja</button>
      </div>
    </form>
  </AppDialog>

  <h2>Formas de pagamento</h2>
  <p class="muted">A taxa entra no cálculo da margem. Forma inativa some da tela de venda.</p>
  <LoadState :loading="methods.loading.value" :error="methods.error.value" @retry="methods.reload">
    <div class="table-scroll">
      <table v-stack>
        <thead><tr><th>Nome</th><th>Taxa (%)</th><th>Ativa</th><th><span class="visually-hidden">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="m in methods.data.value" :key="m.code">
            <td><input v-model="m.name" :aria-label="`Nome da forma ${m.code}`" /></td>
            <td><input v-model="m.fee_percent" class="short" inputmode="decimal" :aria-label="`Taxa de ${m.name}`" /></td>
            <td><input v-model="m.active" type="checkbox" :aria-label="`${m.name} ativa`" /></td>
            <td>
              <button type="button" @click="saveMethod(m)">Salvar</button>
              <span v-if="savedMethod === m.code" class="saved" role="status"> Salvo.</span>
              <span v-if="methodError[m.code]" class="negative-value" role="alert"> {{ methodError[m.code] }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>
</template>

<style scoped>
.form {
  max-width: 56rem;
}
.short {
  width: 6rem;
  text-align: right;
}
.saved {
  color: var(--ok);
}
</style>
