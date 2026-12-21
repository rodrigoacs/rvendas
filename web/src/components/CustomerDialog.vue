<script setup>
// Diálogo "Cliente da venda": mostra o cliente atual, busca outro e volta para consumidor final.
// Quem usa decide o que a escolha faz (venda em aberto ou troca na venda finalizada) e pode pôr
// uma ação a mais no rodapé (slot footer), como "Cadastrar cliente novo".
import { computed, ref } from 'vue';
import { addressLine } from '../composables/address.js';
import { document } from '../composables/format.js';
import AppDialog from './AppDialog.vue';
import Autocomplete from './Autocomplete.vue';

defineProps({ open: Boolean, customer: Object, error: String, intro: String });
const emit = defineEmits(['pick', 'close']);
const search = ref(null);
// term: quem abre um cadastro aproveita o que já foi digitado na busca.
defineExpose({ focus: () => search.value?.focus(), term: computed(() => search.value?.term ?? '') });
</script>

<template>
  <AppDialog :open="open" class="customer-dialog" title="Cliente da venda" :error="error" @close="emit('close')">
    <template v-if="customer">
      <p>
        <strong>{{ customer.name }}</strong><br />
        <span v-if="customer.address">{{ addressLine(customer.address) }}</span>
        <span v-else class="muted">Sem endereço cadastrado.</span>
        <template v-if="customer.document"><br /><small class="muted num">{{ document(customer.document) }}</small></template>
      </p>
      <button type="button" class="link" @click="emit('pick', null)">Trocar para consumidor final</button>
    </template>
    <p v-else class="muted">{{ intro ?? 'Consumidor final.' }}</p>
    <Autocomplete ref="search" label="Buscar cliente" path="/customers" placeholder="Nome, CPF/CNPJ ou telefone" @select="(c) => emit('pick', c.id)">
      <template #default="{ item }">
        <span class="customer-option">{{ item.name }} <small class="muted">{{ addressLine(item.address) || 'sem endereço' }}</small></span>
      </template>
    </Autocomplete>
    <div class="dialog-footer">
      <button type="button" @click="emit('close')">Voltar</button>
      <slot name="footer" />
    </div>
  </AppDialog>
</template>

<style scoped>
/* Mais larga no computador para nome e endereço caberem numa linha só, e caberem mais clientes
   na lista sem rolar. No celular segue a folha presa embaixo do AppDialog. */
@media (min-width: 601px) {
  .customer-dialog {
    width: min(48rem, calc(100vw - 2rem));
  }
}
.customer-option {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: var(--space-2);
}
</style>
