<script setup>
// Ficha e formulário de um item por cima da lista: ?open=<id> mostra a ficha, ?edit=<id|new> o formulário.
// Fica na URL para o voltar do navegador fechar e os links abrirem direto.
import { computed, ref } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router';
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

// Formulário mexido: Fechar, Cancelar, Esc e o voltar do navegador passam todos pela rota, e é nela
// que a saída espera a confirmação. Sessão vencida segue para a tela de entrar.
const dirty = ref(false);
const leaving = ref(null); // para onde ia
function hold(to) {
  if (!dirty.value || to.name === 'login') return true;
  leaving.value = to.fullPath;
  return false;
}
onBeforeRouteUpdate(hold);
onBeforeRouteLeave(hold);
function discard() {
  const to = leaving.value;
  dirty.value = false;
  leaving.value = null;
  router.replace(to);
}

// Tira o modal da URL e, com id, mostra a ficha do item.
function show(id) {
  const { open, edit, completed, ...query } = route.query;
  router.replace({ query: id ? { ...query, open: id } : query });
}
function close() {
  if (!view.value) return;
  show(null);
  if (!dirty.value) emit('closed');
}
function saved(item) {
  dirty.value = false;
  show(String(item.id));
  emit('closed'); // a lista recarrega por baixo
}
const cancel = () => (view.value.id && editing.value ? show(view.value.id) : close());
</script>

<template>
  <AppDialog :open="!!view" :title="title" wide :locked="dirty" @reopened="leaving = null" @input="dirty = !!editing" @close="close">
    <component :is="view.is" v-if="view" :id="view.id" :key="`${editing ? 'edit' : 'open'}-${view.id}`" @saved="saved" @cancel="cancel" />
  </AppDialog>
  <AppDialog :open="!!leaving" title="Descartar as alterações?" @close="leaving = null">
    <p>O que você digitou ainda não foi salvo.</p>
    <div class="dialog-footer">
      <button type="button" @click="leaving = null">Continuar editando</button>
      <button type="button" class="danger" @click="discard">Descartar</button>
    </div>
  </AppDialog>
</template>
