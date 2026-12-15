<script setup>
// Ficha e formulário de um item por cima da lista: ?open=<id> mostra a ficha, ?edit=<id|new> o formulário.
// Fica na URL para o voltar do navegador fechar e os links abrirem direto.
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppDialog from './AppDialog.vue';

// form null: quem não pode editar (o operador nos produtos) só vê a ficha.
const props = defineProps({
  title: { type: String, required: true },
  component: { type: Object, required: true },
  form: { type: Object, default: null },
});
const emit = defineEmits(['closed']);
const route = useRoute();
const router = useRouter();

const editing = computed(() => (props.form ? route.query.edit : undefined));
const view = computed(() =>
  editing.value
    ? { is: props.form, id: editing.value === 'new' ? null : editing.value }
    : route.query.open && { is: props.component, id: route.query.open });

// Tira o modal da URL e, com id, mostra a ficha do item.
function show(id) {
  const { open, edit, completed, ...query } = route.query;
  router.replace({ query: id ? { ...query, open: id } : query });
}
function close() {
  if (!view.value) return;
  show(null);
  emit('closed');
}
function saved(item) {
  show(String(item.id));
  emit('closed'); // a lista recarrega por baixo
}
const cancel = () => (view.value.id && editing.value ? show(view.value.id) : close());
</script>

<template>
  <AppDialog :open="!!view" :title="title" wide @close="close">
    <component :is="view.is" v-if="view" :id="view.id" :key="`${editing ? 'edit' : 'open'}-${view.id}`" @saved="saved" @cancel="cancel" />
  </AppDialog>
</template>
