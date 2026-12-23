<script setup>
import { ref } from 'vue';
import { api } from '../api/client.js';
import AddressFields from '../components/AddressFields.vue';
import AppCheckbox from './AppCheckbox.vue';
import AppNotice from './AppNotice.vue';
import AppSelect from './AppSelect.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { addressFilled, emptyAddress } from '../composables/address.js';
import { fieldError as e } from '../composables/format.js';
import { showFormError } from '../composables/formError.js';
import { useLoader } from '../composables/useLoader.js';

// id null: cadastro. Salvar devolve o item salvo; quem abriu o formulário decide o que mostrar.
const { id } = defineProps({ id: { type: String, default: null } });
const emit = defineEmits(['saved', 'cancel']);
const FIELDS = ['type', 'name', 'trade_name', 'document', 'state_registration', 'email', 'phone', 'mobile', 'notes', 'marketing_opt_in', 'active'];

const TYPES = [{ value: 'PF', label: 'Pessoa física' }, { value: 'PJ', label: 'Pessoa jurídica' }];

const form = ref({ type: 'PF', marketing_opt_in: false, active: true });
const address = ref(emptyAddress()); // só no cadastro; na edição os endereços ficam na página do cliente
const loader = useLoader(async () => {
  const c = await api.get(`/customers/${id}`);
  form.value = Object.fromEntries(FIELDS.map((k) => [k, c[k] ?? (typeof form.value[k] === 'boolean' ? false : '')]));
  return c;
}, { immediate: !!id });
const error = ref(null);
const formEl = ref(null);
const saving = ref(false);

async function save() {
  saving.value = true;
  error.value = null;
  try {
    const body = Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]));
    if (!id && addressFilled(address.value)) body.addresses = [address.value];
    const c = id ? await api.patch(`/customers/${id}`, body) : await api.post('/customers', body);
    emit('saved', c);
  } catch (x) {
    error.value = x;
    showFormError(formEl.value);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <h2>{{ id ? `Editar ${loader.data.value?.name ?? 'cliente'}` : 'Cadastrar cliente' }}</h2>
  <LoadState :loading="loader.loading.value" :error="loader.error.value" @retry="loader.reload">
    <form ref="formEl" class="block-box form" novalidate @submit.prevent="save">
      <AppNotice v-if="error" type="error" role="alert">{{ error.fields ? 'Confira os campos marcados.' : error.message }}</AppNotice>

      <fieldset class="section">
        <legend>Identificação</legend>
        <div>
          <div class="grid">
            <FormField v-slot="f" label="Tipo">
              <AppSelect :id="f.id" v-model="form.type" :items="TYPES" />
            </FormField>
            <FormField v-slot="f" :label="form.type === 'PF' ? 'CPF' : 'CNPJ'" :error="e(error, 'document')" :hint="form.type === 'PJ' ? 'Aceita o CNPJ com letras (novo formato).' : 'Opcional.'">
              <UInput :id="f.id" v-model="form.document" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <FormField v-slot="f" :label="form.type === 'PF' ? 'Nome' : 'Razão social'" :error="e(error, 'name')">
            <UInput :id="f.id" v-model="form.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div v-if="form.type === 'PJ'" class="grid">
            <FormField v-slot="f" label="Nome fantasia" :error="e(error, 'trade_name')">
              <UInput :id="f.id" v-model="form.trade_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Inscrição estadual" :error="e(error, 'state_registration')" hint="Números ou ISENTO.">
              <UInput :id="f.id" v-model="form.state_registration" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Contato</legend>
        <div>
          <div class="grid">
            <FormField v-slot="f" label="Celular" :error="e(error, 'mobile')">
              <UInput :id="f.id" v-model="form.mobile" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Telefone fixo" :error="e(error, 'phone')">
              <UInput :id="f.id" v-model="form.phone" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="E-mail" :error="e(error, 'email')">
              <UInput :id="f.id" v-model="form.email" type="email" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <AppCheckbox v-model="form.marketing_opt_in">O cliente autorizou receber ofertas por WhatsApp ou e-mail</AppCheckbox>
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
            <UTextarea :id="f.id" v-model="form.notes" />
          </FormField>
          <AppCheckbox v-if="id" v-model="form.active">Cliente ativo</AppCheckbox>
          <p v-if="id" class="muted">Os endereços ficam na ficha do cliente.</p>
        </div>
      </fieldset>

      <div class="action-bar">
        <UButton @click="emit('cancel')">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar cliente' }}</UButton>
      </div>
    </form>
  </LoadState>
</template>

<style scoped>
.form {
  max-width: 64rem;
}
</style>
