<script setup>
// Campos de um endereço, editando o objeto recebido. `errorPrefix` casa os erros da API
// (ex.: 'addresses.0.' no cadastro do cliente com endereço).
import AppSelect from './AppSelect.vue';
import FormField from './FormField.vue';
import SuggestInput from './SuggestInput.vue';
import { fieldError } from '../composables/format.js';

defineProps({ address: { type: Object, required: true }, error: Object, errorPrefix: { type: String, default: '' } });

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const STATES = [{ value: '', label: 'Escolha' }, ...UFS.map((s) => ({ value: s, label: s }))];
</script>

<template>
  <div class="grid">
    <FormField v-slot="f" label="CEP" :error="fieldError(error, `${errorPrefix}postal_code`)">
      <UInput :id="f.id" v-model="address.postal_code" inputmode="numeric" autocomplete="postal-code" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
    <FormField v-slot="f" label="Cidade" :error="fieldError(error, `${errorPrefix}city`)">
      <SuggestInput :id="f.id" v-model="address.city" field="city" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
    <FormField v-slot="f" label="UF" :error="fieldError(error, `${errorPrefix}state`)">
      <AppSelect :id="f.id" v-model="address.state" :items="STATES" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
  </div>
  <FormField v-slot="f" label="Rua ou avenida" :error="fieldError(error, `${errorPrefix}street`)">
    <UInput :id="f.id" v-model="address.street" autocomplete="address-line1" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
  </FormField>
  <div class="grid">
    <FormField v-slot="f" label="Número" :error="fieldError(error, `${errorPrefix}number`)">
      <UInput :id="f.id" v-model="address.number" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
    <FormField v-slot="f" label="Complemento" :error="fieldError(error, `${errorPrefix}complement`)">
      <UInput :id="f.id" v-model="address.complement" autocomplete="address-line2" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
    <FormField v-slot="f" label="Bairro" :error="fieldError(error, `${errorPrefix}district`)">
      <SuggestInput :id="f.id" v-model="address.district" field="district" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
    </FormField>
  </div>
  <FormField v-slot="f" label="Ponto de referência" hint="Ajuda na entrega de material. Ex.: portão azul, ao lado da padaria." :error="fieldError(error, `${errorPrefix}reference`)">
    <UInput :id="f.id" v-model="address.reference" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
  </FormField>
</template>
