<script setup>
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import AppCheckbox from './AppCheckbox.vue';
import AppDialog from '../components/AppDialog.vue';
import AppNotice from './AppNotice.vue';
import AppSelect from './AppSelect.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import SuggestInput from '../components/SuggestInput.vue';
import { decimal, fieldError as e, withBrand } from '../composables/format.js';
import { showFormError } from '../composables/formError.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

// id null: cadastro. Salvar devolve o item salvo; quem abriu o formulário decide o que mostrar.
const { id } = defineProps({ id: { type: String, default: null } });
const emit = defineEmits(['saved', 'cancel']);
const { can } = useSession();
const FIELDS = ['name', 'sku', 'ean', 'brand', 'category_id', 'unit', 'ncm', 'price', 'cost', 'description',
  'weight_kg', 'height_cm', 'width_cm', 'length_cm', 'counter_reserve', 'min_stock', 'sell_online', 'active'];

// Como se escreve na loja: vírgula, e centavos no dinheiro.
const MONEY = ['price', 'cost'];
const NUMBERS = ['weight_kg', 'height_cm', 'width_cm', 'length_cm', 'counter_reserve', 'min_stock'];
const editable = (k, v) => (MONEY.includes(k) ? decimal(v) : NUMBERS.includes(k) ? String(v ?? '').replace('.', ',') : v ?? '');

const formEl = ref(null);
const form = ref({ unit: 'UN', sell_online: false, active: true });
const categories = useLoader(() => api.get('/categories'));
const categoryOptions = computed(() => [{ value: '', label: 'Sem categoria' }, ...(categories.data.value ?? []).map((c) => ({ value: c.id, label: c.name }))]);
// Preços além do à vista, um campo por condição cadastrada em Empresa e lojas.
const terms = useLoader(async () => (await api.get('/price-terms')).filter((t) => t.code !== 'cash'));
const prices = ref({});
const loader = useLoader(async () => {
  const p = await api.get(`/products/${id}`);
  form.value = Object.fromEntries(FIELDS.map((k) => [k, editable(k, p[k])]));
  prices.value = Object.fromEntries(Object.entries(p.prices ?? {}).map(([k, v]) => [k, decimal(v)]));
  return p;
}, { immediate: !!id });

const error = ref(null);
const saving = ref(false);
async function save() {
  saving.value = true;
  error.value = null;
  try {
    // Sem a permissão de ver custo, o custo nem vai: a API recusaria.
    const body = Object.fromEntries(Object.entries(form.value).filter(([k]) => k !== 'cost' || can('view_cost')).map(([k, v]) => [k, v === '' ? null : v]));
    // Só as condições que estão na tela: em branco apaga o preço, e a venda volta ao à vista.
    body.prices = Object.fromEntries((terms.data.value ?? []).map((t) => [t.code, prices.value[t.code] || null]));
    const p = id ? await api.patch(`/products/${id}`, body) : await api.post('/products', body);
    emit('saved', p);
  } catch (x) {
    error.value = x;
    showFormError(formEl.value);
  } finally {
    saving.value = false;
  }
}

const creatingCategory = ref(false);
const newCategory = ref('');
const categoryError = ref('');
const { busy, guard } = useBusy();
const createCategory = guard(async () => {
  categoryError.value = '';
  try {
    const c = await api.post('/categories', { name: newCategory.value });
    await categories.reload();
    form.value.category_id = c.id;
    newCategory.value = '';
    creatingCategory.value = false;
  } catch (x) {
    categoryError.value = x.fields?.name ?? x.message;
  }
});
</script>

<template>
  <h2>{{ id ? `Editar ${loader.data.value ? withBrand(loader.data.value) : 'produto'}` : 'Cadastrar produto' }}</h2>
  <LoadState :loading="loader.loading.value" :error="loader.error.value" @retry="loader.reload">
    <form ref="formEl" class="block-box form" novalidate @submit.prevent="save">
      <AppNotice v-if="error" type="error" role="alert">{{ error.fields ? 'Confira os campos marcados.' : error.message }}</AppNotice>

      <fieldset class="section">
        <legend>Identificação</legend>
        <div>
          <FormField v-slot="f" label="Nome" :error="e(error, 'name')">
            <UInput :id="f.id" v-model="form.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="grid">
            <FormField v-slot="f" label="SKU" :error="e(error, 'sku')" hint="Código interno da loja.">
              <UInput :id="f.id" v-model="form.sku" autocapitalize="characters" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Código de barras (EAN)" :error="e(error, 'ean')">
              <UInput :id="f.id" v-model="form.ean" inputmode="numeric" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Unidade" :error="e(error, 'unit')" hint="UN, KG, M, M2, SC...">
              <SuggestInput :id="f.id" v-model="form.unit" field="unit" autocapitalize="characters" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <div class="grid">
            <FormField v-slot="f" label="Categoria" :error="e(error, 'category_id')">
              <div class="with-button">
                <AppSelect :id="f.id" v-model="form.category_id" :items="categoryOptions" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
                <UButton @click="(categoryError = ''), (creatingCategory = true)">Nova</UButton>
              </div>
            </FormField>
            <FormField v-slot="f" label="Marca" :error="e(error, 'brand')">
              <SuggestInput :id="f.id" v-model="form.brand" field="brand" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="NCM" :error="e(error, 'ncm')"><UInput :id="f.id" v-model="form.ncm" inputmode="numeric" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          </div>
          <FormField v-slot="f" label="Descrição"><UTextarea :id="f.id" v-model="form.description" /></FormField>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Preço e estoque</legend>
        <div>
          <div class="grid pairs">
            <FormField v-slot="f" label="Preço à vista (R$)" :error="e(error, 'price')" hint="Sem preço, não entra na venda.">
              <UInput :id="f.id" v-model="form.price" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-if="can('view_cost')" v-slot="f" label="Custo (R$)" :error="e(error, 'cost')" hint="Usado na margem. Só quem pode ver custo vê.">
              <UInput :id="f.id" v-model="form.cost" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Estoque mínimo" :error="e(error, 'min_stock')" hint="Avisa a hora de repor.">
              <UInput :id="f.id" v-model="form.min_stock" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Reserva do balcão" :error="e(error, 'counter_reserve')" hint="Não vai para a venda online.">
              <UInput :id="f.id" v-model="form.counter_reserve" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <h3>Preço nas outras condições (R$)</h3>
          <p class="muted">Em branco, a venda usa o preço à vista. Mudar o à vista não muda estes.</p>
          <LoadState :loading="terms.loading.value" :error="terms.error.value" @retry="terms.reload">
            <div class="grid pairs">
              <FormField v-for="t in terms.data.value" :key="t.code" v-slot="f" :label="t.name" :error="e(error, `prices.${t.code}`)">
                <UInput :id="f.id" v-model="prices[t.code]" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
              </FormField>
            </div>
          </LoadState>
          <p class="muted">O estoque não muda aqui: use Entrada e saída ou o inventário.</p>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Envio (venda online)</legend>
        <div>
          <AppCheckbox v-model="form.sell_online" class="sell-online">Vender online (exige preço, peso e as três medidas)</AppCheckbox>
          <div class="grid pairs">
            <FormField v-slot="f" label="Peso (kg)" :error="e(error, 'weight_kg')"><UInput :id="f.id" v-model="form.weight_kg" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Altura (cm)" :error="e(error, 'height_cm')"><UInput :id="f.id" v-model="form.height_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Largura (cm)" :error="e(error, 'width_cm')"><UInput :id="f.id" v-model="form.width_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Comprimento (cm)" :error="e(error, 'length_cm')"><UInput :id="f.id" v-model="form.length_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="id" class="section">
        <legend>Situação</legend>
        <AppCheckbox v-model="form.active">Produto ativo (inativo some da venda e da contagem)</AppCheckbox>
      </fieldset>

      <div class="action-bar">
        <UButton @click="emit('cancel')">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar produto' }}</UButton>
      </div>
    </form>
  </LoadState>

  <AppDialog :open="creatingCategory" title="Cadastrar categoria" @close="creatingCategory = false">
    <form novalidate @submit.prevent="newCategory.trim() && createCategory()">
      <FormField v-slot="f" label="Nome da categoria" :error="categoryError || undefined">
        <UInput :id="f.id" v-model="newCategory" autocomplete="off" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <div class="dialog-footer">
        <UButton @click="creatingCategory = false">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="busy || !newCategory.trim()">Criar e usar</UButton>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.form {
  max-width: 64rem;
}
/* No modal o respiro já é do modal: campos alinhados com o título. */
dialog .form {
  padding: 0;
  box-shadow: none;
}
/* Celular: número é curto, dois por linha; metade da rolagem. */
@media (max-width: 600px) {
  .pairs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pairs :deep(label) {
    font-size: 0.9rem; /* rótulo numa linha: os dois campos ficam na mesma altura */
  }
  .sell-online + .pairs {
    margin-top: var(--space-2);
  }
}
.with-button {
  display: flex;
  gap: var(--space-2);
}
</style>
