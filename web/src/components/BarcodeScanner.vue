<script setup>
// Lê o código de barras pela câmera do celular. O Safari do iPhone não tem o BarcodeDetector,
// então a leitura é da zxing, que roda em qualquer navegador. Ela só carrega quando a câmera abre.
// Só aparece em tela de toque: no computador o leitor USB já digita o código no campo.
import { nextTick, onBeforeUnmount, ref } from 'vue';
import AppDialog from './AppDialog.vue';

// compact: só o ícone, 52px, ao lado do campo. continuous: depois de ler, a câmera continua aberta
// para o próximo código (o mesmo código só vale de novo depois de 2 s, para não lançar em dobro).
const props = defineProps({ compact: Boolean, continuous: Boolean });
const emit = defineEmits(['detected']);
let last = { code: '', at: 0 };
const available = !!navigator.mediaDevices?.getUserMedia && matchMedia('(pointer: coarse)').matches;
const open = ref(false);
const video = ref(null);
const error = ref('');
let controls = null;

async function start() {
  error.value = '';
  open.value = true;
  await nextTick();
  try {
    const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
    // Só os formatos de produto: menos formatos, leitura mais rápida.
    const formats = ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'ITF'].map((f) => BarcodeFormat[f]);
    const reader = new BrowserMultiFormatReader(new Map([[DecodeHintType.POSSIBLE_FORMATS, formats]]));
    controls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video.value, (result) => {
      if (!result || !controls) return;
      const code = result.getText();
      if (props.continuous) {
        if (code === last.code && Date.now() - last.at < 2000) return;
        last = { code, at: Date.now() };
        navigator.vibrate?.(60);
      } else close();
      emit('detected', code);
    });
    if (!open.value) close(); // fechou antes da câmera ligar
  } catch (e) {
    error.value = e?.name === 'NotAllowedError'
      ? 'O navegador não deixou usar a câmera. Libere a câmera para este site nos ajustes do navegador e tente de novo.'
      : 'Não foi possível abrir a câmera deste aparelho.';
  }
}

function close() {
  controls?.stop();
  controls = null;
  open.value = false;
}
onBeforeUnmount(close);
</script>

<template>
  <button v-if="available" type="button" class="scan" :class="{ compact }" :aria-label="compact ? 'Ler com a câmera' : undefined" @click="start">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M10 8v8M13 8v8M16 8v8" /></svg>
    <template v-if="!compact">Ler com a câmera</template>
  </button>
  <AppDialog :open="open" title="Ler código de barras" @close="close">
    <p v-if="error" class="negative-value" role="alert">{{ error }}</p>
    <template v-else>
      <video ref="video" class="preview" muted playsinline autoplay />
      <p class="muted">Aponte para o código de barras, com o código inteiro dentro do quadro.<template v-if="continuous"> Cada código lido entra na venda; feche quando terminar.</template></p>
      <button v-if="continuous" type="button" class="full-width" @click="close">Fechar a câmera</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.scan {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}
/* Ao lado do campo, no celular: um quadrado escuro de 52px, fácil de achar com o polegar. */
.scan.compact {
  min-width: 52px;
  min-height: 52px;
  padding: 0;
  background: var(--plate);
  color: var(--on-plate);
}
.scan.compact:hover {
  background: var(--plate);
  color: var(--on-plate);
}
.full-width {
  width: 100%;
}
.scan svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.preview {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  background: var(--plate); /* fundo da câmera antes da imagem chegar */
  border-radius: var(--radius);
}
</style>
