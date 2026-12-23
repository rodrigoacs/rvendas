<script setup>
import AppDialog from './AppDialog.vue';

defineProps({ open: Boolean });
const emit = defineEmits(['keep', 'discard']);
</script>

<template>
  <AppDialog :open="open" title="Descartar as alterações?" @close="emit('keep')">
    <p>O que você digitou ainda não foi salvo.</p>
    <div class="dialog-footer">
      <button type="button" @click="emit('keep')">Continuar editando</button>
      <button type="button" class="danger" @click="emit('discard')">Descartar</button>
    </div>
  </AppDialog>
</template>
