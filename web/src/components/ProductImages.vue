<script setup>
// Fotos do produto: quem cadastra produto envia, ordena e exclui; os outros só veem. A primeira é a
// capa, e a ordem é a que vai para os marketplaces.
import { computed, ref } from 'vue';
import { api, imageUrl } from '../api/client.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';
import AppDialog from './AppDialog.vue';
import LoadState from './LoadState.vue';

const { productId, name } = defineProps({ productId: { type: String, required: true }, name: { type: String, required: true } });
const { can } = useSession();
const path = `/products/${productId}/images`;
const images = useLoader(() => api.get(path));

const input = ref(null);
const progress = ref('');
const failures = ref([]);
const { busy, guard } = useBusy();
const upload = guard(async (files) => {
  failures.value = [];
  // Uma por vez: a ordem escolhida se mantém e a internet da loja não divide a banda.
  for (const [i, file] of files.entries()) {
    progress.value = files.length > 1 ? `Enviando ${i + 1} de ${files.length}...` : 'Enviando...';
    try {
      images.data.value = await api.post(path, file);
    } catch (e) {
      failures.value.push(`${file.name}: ${e.message}`);
    }
  }
  progress.value = '';
});
function pick(event) {
  const files = [...event.target.files];
  event.target.value = ''; // escolher o mesmo arquivo de novo dispara o change
  if (files.length) upload(files);
}

const openId = ref(null);
const index = computed(() => (images.data.value ?? []).findIndex((i) => i.id === openId.value));
const current = computed(() => images.data.value?.[index.value]);
const confirming = ref(false);
const error = ref(null);
// O Mercado Livre recusa foto com menos de 500 px.
const small = (i) => Math.min(i.width, i.height) < 500;
function open(id) {
  error.value = null;
  confirming.value = false;
  openId.value = id;
}
const change = guard(async (request) => {
  error.value = null;
  try {
    images.data.value = await request();
    if (!current.value) openId.value = null;
  } catch (e) {
    error.value = e;
  }
});
function moveTo(position) {
  const ids = images.data.value.map((i) => i.id).filter((id) => id !== openId.value);
  ids.splice(position, 0, openId.value);
  change(() => api.put(`${path}/order`, { ids }));
}
</script>

<template>
  <section aria-labelledby="images-title">
    <div class="title">
      <h3 id="images-title">Fotos</h3>
      <template v-if="can('manage_products')">
        <button type="button" :disabled="busy" @click="input.click()">Adicionar fotos</button>
        <input ref="input" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden @change="pick" />
      </template>
      <span v-if="images.data.value?.length === 0 && !progress" class="muted">Nenhuma foto ainda.</span>
      <span v-if="progress" class="muted" role="status">{{ progress }}</span>
    </div>
    <div v-if="failures.length" class="notice error" role="alert"><p v-for="f in failures" :key="f">{{ f }}</p></div>
    <LoadState :loading="images.loading.value && !images.data.value" :error="images.error.value" @retry="images.reload">
      <ul v-if="images.data.value?.length" class="photos">
        <li v-for="(image, i) in images.data.value" :key="image.id">
          <button type="button" :aria-label="`Abrir foto ${i + 1} de ${images.data.value.length}${i ? '' : ', capa'}`" @click="open(image.id)">
            <img :src="imageUrl(image.file, { thumb: true })" alt="" width="104" height="104" loading="lazy" />
          </button>
          <small v-if="!i" class="muted">Capa</small>
          <small v-if="small(image)" class="small-photo">Pequena</small>
        </li>
      </ul>
    </LoadState>

    <AppDialog :open="!!current" :title="`Foto ${index + 1} de ${images.data.value?.length}`" :error="error" @close="openId = null">
      <template v-if="current">
        <img class="full" :src="imageUrl(current.file)" :alt="`${name}, foto ${index + 1}`" :width="current.width" :height="current.height" />
        <p class="muted num">{{ current.width }} × {{ current.height }} px<template v-if="small(current)">. Pequena: o Mercado Livre pede pelo menos 500 × 500.</template></p>
        <template v-if="can('manage_products') && !confirming">
          <div v-if="images.data.value.length > 1" class="actions">
            <button type="button" :disabled="busy || !index" @click="moveTo(0)">Usar como capa</button>
            <button type="button" :disabled="busy || !index" @click="moveTo(index - 1)">Mover para antes</button>
            <button type="button" :disabled="busy || index === images.data.value.length - 1" @click="moveTo(index + 1)">Mover para depois</button>
          </div>
        </template>
        <p v-if="confirming">Excluir esta foto? Não dá para desfazer.</p>
        <div class="dialog-footer">
          <template v-if="confirming">
            <button type="button" @click="confirming = false">Voltar</button>
            <button type="button" class="danger" :disabled="busy" @click="(confirming = false), change(() => api.delete(`${path}/${current.id}`))">Excluir a foto</button>
          </template>
          <template v-else>
            <button v-if="can('manage_products')" type="button" class="danger quiet" @click="confirming = true">Excluir foto</button>
            <button type="button" @click="openId = null">Fechar</button>
          </template>
        </div>
      </template>
    </AppDialog>
  </section>
</template>

<style scoped>
.title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin-bottom: var(--space-2);
}
.title h3 {
  margin: 0;
}
.photos {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0 0 var(--space-3);
  padding: 0;
  list-style: none;
}
.photos li {
  display: flex;
  flex-direction: column;
  align-items: center;
}
.photos button {
  height: auto;
  padding: 2px;
  background: var(--surface);
  border: 1px solid var(--border-light);
}
.photos button:hover {
  border-color: var(--border);
}
.photos img {
  display: block;
  border-radius: 8px;
}
/* Celular: quatro por linha, para o preço e o estoque aparecerem sem rolar. */
@media (max-width: 600px) {
  .photos {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .photos img {
    width: 100%;
    height: auto;
  }
}
.small-photo {
  color: var(--yellow-text);
}
.full {
  display: block;
  width: 100%;
  height: auto;
  max-height: 60dvh;
  object-fit: contain;
}
</style>
