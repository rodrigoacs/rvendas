import { reactive, ref, watch } from 'vue';

// Diálogo de formulário que só fecha com algo digitado depois de confirmar (DiscardDialog).
// `item` é o ref em edição: null fecha. Trocar o item (abrir, salvar, descartar) zera o "mexido".
// `dialog` vai no AppDialog com v-bind; `leave` no Cancelar.
export function useDiscard(item) {
  const dirty = ref(false);
  const asking = ref(false);
  watch(item, () => (dirty.value = asking.value = false), { flush: 'sync' });
  const discard = () => (item.value = null);
  const leave = () => (dirty.value ? (asking.value = true) : discard());
  const keep = () => (asking.value = false);
  const dialog = reactive({ locked: dirty, onInput: () => (dirty.value = true), onClose: leave, onReopened: keep });
  return reactive({ asking, leave, keep, discard, dialog });
}
