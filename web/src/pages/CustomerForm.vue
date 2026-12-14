<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AddressFields from '../components/AddressFields.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { addressFilled, emptyAddress } from '../composables/address.js';
import { fieldError as e } from '../composables/format.js';
import { useLoader } from '../composables/useLoader.js';

const route = useRoute();
const router = useRouter();
const id = route.params.id;
const FIELDS = ['type', 'name', 'trade_name', 'document', 'state_registration', 'email', 'phone', 'mobile', 'notes', 'marketing_opt_in', 'active'];

const form = ref({ type: 'PF', marketing_opt_in: false, active: true });
const address = ref(emptyAddress()); // só no cadastro; na edição os endereços ficam na página do cliente
const loader = useLoader(async () => {
  const c = await api.get(`/customers/${id}`);
  form.value = Object.fromEntries(FIELDS.map((k) => [k, c[k] ?? (typeof form.value[k] === 'boolean' ? false : '')]));
  return c;
}, { immediate: !!id });
const error = ref(null);
const saving = ref(false);

async function save() {
  saving.value = true;
  error.value = null;
  try {
    const body = Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]));
    if (!id && addressFilled(address.value)) body.addresses = [address.value];
    const c = id ? await api.patch(`/customers/${id}`, body) : await api.post('/customers', body);
    router.push({ name: 'customer', params: { id: c.id } });
  } catch (x) {
    error.value = x;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <RouterLink :to="id ? { name: 'customer', params: { id } } : { name: 'customers' }" class="back">{{ id ? 'Voltar ao cliente' : 'Clientes' }}</RouterLink>
  <h1>{{ id ? `Editar ${loader.data.value?.name ?? 'cliente'}` : 'Cadastrar cliente' }}</h1>
  <LoadState :loading="loader.loading.value" :error="loader.error.value" @retry="loader.reload">
    <form class="block form" novalidate @submit.prevent="save">
      <p v-if="error" class="notice error" role="alert">{{ error.fields ? 'Confira os campos marcados.' : error.message }}</p>

      <fieldset class="section">
        <legend>Identificação</legend>
        <div>
          <div class="grid">
            <FormField v-slot="f" label="Tipo">
              <select :id="f.id" v-model="form.type"><option value="PF">Pessoa física</option><option value="PJ">Pessoa jurídica</option></select>
            </FormField>
            <FormField v-slot="f" :label="form.type === 'PF' ? 'CPF' : 'CNPJ'" :error="e(error, 'document')" :hint="form.type === 'PJ' ? 'Aceita o CNPJ com letras (novo formato).' : 'Opcional.'">
              <input :id="f.id" v-model="form.document" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <FormField v-slot="f" :label="form.type === 'PF' ? 'Nome' : 'Razão social'" :error="e(error, 'name')">
            <input :id="f.id" v-model="form.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div v-if="form.type === 'PJ'" class="grid">
            <FormField v-slot="f" label="Nome fantasia" :error="e(error, 'trade_name')">
              <input :id="f.id" v-model="form.trade_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Inscrição estadual" :error="e(error, 'state_registration')" hint="Números ou ISENTO.">
              <input :id="f.id" v-model="form.state_registration" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Contato</legend>
        <div>
          <div class="grid">
            <FormField v-slot="f" label="Celular" :error="e(error, 'mobile')">
              <input :id="f.id" v-model="form.mobile" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Telefone fixo" :error="e(error, 'phone')">
              <input :id="f.id" v-model="form.phone" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="E-mail" :error="e(error, 'email')">
              <input :id="f.id" v-model="form.email" type="email" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <label class="check"><input v-model="form.marketing_opt_in" type="checkbox" /> O cliente autorizou receber ofertas por WhatsApp ou e-mail</label>
        </div>
      </fieldset>

      <fieldset v-if="!id" class="section">
        <legend>Endereço</legend>
        <div>
          <p class="muted">Sai na notinha e é usado na entrega de material. Se preencher, informe ao menos rua, cidade e UF.</p>
          <AddressFields :address="address" :error="error" error-prefix="addresses.0." />
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Outros</legend>
        <div>
          <FormField v-slot="f" label="Observações" :error="e(error, 'notes')">
            <textarea :id="f.id" v-model="form.notes" />
          </FormField>
          <label v-if="id" class="check"><input v-model="form.active" type="checkbox" /> Cliente ativo</label>
          <p v-if="id" class="muted">Os endereços ficam na página do cliente.</p>
        </div>
      </fieldset>

      <div class="action-bar">
        <RouterLink :to="id ? { name: 'customer', params: { id } } : { name: 'customers' }" class="button">Cancelar</RouterLink>
        <button type="submit" class="primary" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar cliente' }}</button>
      </div>
    </form>
  </LoadState>
</template>

<style scoped>
.form {
  max-width: 64rem;
}
</style>
