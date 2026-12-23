<script setup>
// <dialog> nativo: fecha com Esc, prende o foco e devolve o foco para quem abriu.
// Duas famílias, cada uma com uma regra só (Jakob):
// - ficha (wide): um item aberto por cima da lista, como uma página; sai pelo Fechar do topo.
// - diálogo: título, texto ou campos, e o rodapé (.dialog-footer) com sair à esquerda e a ação à
//   direita. Com rodapé, o Fechar do topo some: uma saída só (Hick), embaixo, perto do polegar (Fitts).
import { computed, nextTick, onMounted, provide, ref, watch } from 'vue';
import { portalTargetInjectionKey } from '@nuxt/ui/composables/usePortal';
import AppNotice from './AppNotice.vue';

// wide: ficha de um item, que traz o próprio título; o title fica só como nome acessível.
// error: erro geral (texto, ou o erro da API sem campos marcados), sempre logo abaixo do título.
// locked: há algo por salvar; o Esc só avisa quem abriu (close), sem fechar.
const props = defineProps({ open: Boolean, title: { type: String, required: true }, wide: Boolean, locked: Boolean, error: [String, Object] });
const emit = defineEmits(['close', 'reopened']);
const dialog = ref(null);
const errorBox = ref(null);
// showModal deixa o body inerte e por baixo: menu flutuante do Nuxt UI (AppSelect) abre dentro do diálogo.
// Num elemento só dela: pendurada direto no dialog, a lista atrapalha o Vue ao trocar o conteúdo.
const floating = ref(null);
provide(portalTargetInjectionKey, floating);
const message = computed(() => (typeof props.error === 'string' ? props.error : props.error && !props.error.fields ? props.error.message : ''));
// No formulário longo o topo pode estar fora da tela: o erro rola até ficar à vista.
watch(message, async (m) => m && (await nextTick(), errorBox.value?.$el.scrollIntoView({ block: 'nearest' })));

// O showModal focaria o Fechar; o diálogo curto abre com o cursor no primeiro campo, pronto para digitar.
// A ficha (wide) não: é para ler, e o teclado do celular cobriria a ficha.
const FIELD = 'input:not([type=checkbox]):not([type=radio]):not(:disabled), button[role=combobox]:not(:disabled), textarea:not(:disabled)';
function show() {
  dialog.value.showModal();
  if (!props.wide) dialog.value.querySelector(FIELD)?.focus();
}

function cancel(event) {
  if (!props.locked) return;
  event.preventDefault();
  emit('close');
}
// No segundo Esc seguido o navegador fecha tudo sem perguntar: reabre com o que foi digitado.
function closed() {
  if (!props.locked || !props.open) return emit('close');
  show();
  emit('reopened'); // está por cima de tudo: quem abriu fecha o que ficou por baixo
}

watch(
  () => props.open,
  (open) => (open ? show() : dialog.value?.close()),
  { flush: 'post' },
);
// Aberto já na montagem (link direto para ?open=): o watch só pega mudanças.
onMounted(() => props.open && show());
</script>

<template>
  <dialog ref="dialog" class="dialog" :class="{ wide }" :aria-label="title" @cancel.self="cancel" @close="closed">
    <div class="header">
      <h2 v-if="!wide">{{ title }}</h2>
      <UButton variant="link" class="close" @click="emit('close')">Fechar</UButton>
    </div>
    <AppNotice v-if="message" ref="errorBox" type="error" role="alert">{{ message }}</AppNotice>
    <slot v-if="open" />
    <div ref="floating" />
  </dialog>
</template>

<style scoped>
.dialog {
  border: none;
  border-radius: var(--radius);
  padding: var(--space-3);
  width: min(32rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  color: var(--text);
  background: var(--surface);
  box-shadow: var(--shadow); /* elevação: a folha fica acima da tela escurecida */
}
.dialog.wide {
  width: min(60rem, calc(100vw - 2rem));
}
/* Na ficha, o Fechar fica à direita, na linha do título do item. */
.wide > .header {
  float: right;
  margin-left: var(--space-3);
}
.dialog::backdrop {
  background: var(--scrim);
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.header h2 {
  margin: 0;
}
.dialog:not(.wide) > .header {
  margin-bottom: var(--space-3);
}
/* Diálogo com rodapé: sai pelo Voltar/Cancelar do rodapé ou pelo Esc (ver o topo do script). */
.dialog:not(.wide):has(.dialog-footer) > .header .close {
  display: none;
}
/* Fechar é neutro: botão de texto, como o "Fechar" das folhas do iOS, fora do caminho das ações. */
.close,
.close:hover {
  color: var(--text-muted);
  min-height: var(--target);
  padding: 0 var(--space-2);
}
.close:hover {
  color: var(--text);
}

/* Abrir anima como folha: sobe no celular, aproxima no computador. Responde ao toque, nunca em loop. */
@media (prefers-reduced-motion: no-preference) {
  .dialog[open] {
    animation: sheet-in 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .dialog[open]::backdrop {
    animation: fade-in 0.22s ease-out;
  }
}
@keyframes sheet-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
}
@keyframes fade-in {
  from {
    opacity: 0;
  }
}

/* Celular: diálogo curto vira folha presa embaixo, perto do polegar; a ficha ocupa a tela toda,
   como uma página, e o Fechar fica preso no topo enquanto rola. */
@media (max-width: 600px) {
  .dialog:not(.wide) {
    width: 100vw;
    max-width: 100vw;
    margin: auto 0 0;
    border-radius: var(--radius) var(--radius) 0 0;
    padding-bottom: calc(var(--space-3) + env(safe-area-inset-bottom));
  }
  @keyframes sheet-up {
    from {
      transform: translateY(100%);
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .dialog:not(.wide)[open] {
      animation: sheet-up 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }
  .dialog.wide {
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    padding-top: 0;
  }
  .wide > .header {
    float: none;
    position: sticky;
    top: 0;
    z-index: 2;
    justify-content: flex-end;
    margin: 0 calc(-1 * var(--space-3)) var(--space-2);
    padding: var(--space-2) var(--space-3);
    background: var(--surface);
    border-bottom: 0.5px solid var(--bar-border);
  }
}
</style>
