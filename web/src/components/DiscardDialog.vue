<script setup>
import AppDialog from './AppDialog.vue';

defineProps({ open: Boolean });
const emit = defineEmits(['keep', 'discard']);
</script>

<template>
  <AppDialog :open="open" title="Descartar as alterações?" @close="emit('keep')">
    <p>O que você digitou ainda não foi salvo.</p>
    <div class="dialog-footer">
      <UButton @click="emit('keep')">Continuar editando</UButton>
      <UButton color="error" @click="emit('discard')">Descartar</UButton>
    </div>
  </AppDialog>
</template>
