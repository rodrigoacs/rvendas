import { nextTick, ref, watch } from 'vue';

/**
 * Lista de opções de um campo, pelo teclado: setas percorrem, Enter escolhe. O Esc é do diálogo em volta.
 * As opções na tela têm o id `<id>-<posição>`; a destacada rola para ficar à vista.
 */
export function useListbox(id, items, choose) {
  const open = ref(false);
  const active = ref(-1);
  watch([open, active], async () => {
    await nextTick();
    if (open.value) document.getElementById(`${id}-${active.value}`)?.scrollIntoView({ block: 'nearest' });
  });
  function onKeydown(e) {
    if (!open.value) return;
    if (e.key === 'ArrowDown') active.value = Math.min(active.value + 1, items.value.length - 1);
    else if (e.key === 'ArrowUp') active.value = Math.max(active.value - 1, 0);
    else if (e.key === 'Enter' && items.value[active.value]) choose(items.value[active.value]);
    else return;
    e.preventDefault();
  }
  return { open, active, onKeydown };
}
