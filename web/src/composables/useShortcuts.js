import { onBeforeUnmount, onMounted } from 'vue';

// Todas as teclas de atalho do RVendas numa tabela só (D9 em docs/ux-leis.md): trocar uma tecla é
// mudar uma linha. Nenhuma é letra solta nem Enter fora de campo: o leitor de código digita os dois.
// Teclas de função valem mesmo com o foco num campo (é onde o leitor deixa o foco).
export const SHORTCUTS = {
  product: { key: 'F2', label: 'F2' },
  customer: { key: 'F4', label: 'F4' },
  discount: { key: 'F6', label: 'F6' },
  receive: { key: 'F8', label: 'F8' },
  finish: { key: 'F10', label: 'F10' },
  print: { key: 'p', ctrl: true, label: 'Ctrl+P' },
  clear: { key: 'Escape', label: 'Esc' },
};

const matches = (e, s) =>
  e.key.toLowerCase() === s.key.toLowerCase() && e.ctrlKey === !!s.ctrl && e.altKey === !!s.alt && !e.metaKey;

/** Liga os atalhos da página enquanto ela está montada: `{ product: () => ..., clear: () => ... }`. */
export function useShortcuts(handlers) {
  function onKeydown(e) {
    // Diálogo e lista de escolha abertos têm o próprio teclado (Esc fecha); componente que já tratou a tecla
    // também vale. O AppSelect ouve o Esc na janela depois daqui: o defaultPrevented ainda não diz nada.
    if (e.defaultPrevented || document.querySelector('dialog[open], button[role=combobox][aria-expanded=true]')) return;
    for (const [action, handler] of Object.entries(handlers)) {
      if (handler && matches(e, SHORTCUTS[action])) {
        e.preventDefault();
        handler();
        return;
      }
    }
  }
  onMounted(() => window.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
}
