<script setup>
import { ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import SuggestedValues from '../components/SuggestedValues.vue';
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
const loader = useLoader(async () => {
  const p = await api.get(`/products/${id}`);
  form.value = Object.fromEntries(FIELDS.map((k) => [k, editable(k, p[k])]));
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
    <form ref="formEl" class="block form" novalidate @submit.prevent="save">
      <p v-if="error" class="notice error" role="alert">{{ error.fields ? 'Confira os campos marcados.' : error.message }}</p>

      <fieldset class="section">
        <legend>Identificação</legend>
        <div>
          <FormField v-slot="f" label="Nome" :error="e(error, 'name')">
            <input :id="f.id" v-model="form.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
          </FormField>
          <div class="grid">
            <FormField v-slot="f" label="SKU" :error="e(error, 'sku')" hint="Código interno da loja.">
              <input :id="f.id" v-model="form.sku" autocapitalize="characters" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Código de barras (EAN)" :error="e(error, 'ean')">
              <input :id="f.id" v-model="form.ean" inputmode="numeric" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Unidade" :error="e(error, 'unit')" hint="UN, KG, M, M2, SC...">
              <input :id="f.id" v-model="form.unit" autocapitalize="characters" autocomplete="off" :list="`${f.id}-options`" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
              <SuggestedValues :id="`${f.id}-options`" field="unit" />
            </FormField>
          </div>
          <div class="grid">
            <FormField v-slot="f" label="Categoria" :error="e(error, 'category_id')">
              <div class="with-button">
                <select :id="f.id" v-model="form.category_id" :aria-invalid="f.invalid" :aria-describedby="f.describedby">
                  <option value="">Sem categoria</option>
                  <option v-for="cat in categories.data.value" :key="cat.id" :value="cat.id">{{ cat.name }}</option>
                </select>
                <button type="button" @click="(categoryError = ''), (creatingCategory = true)">Nova</button>
              </div>
            </FormField>
            <FormField v-slot="f" label="Marca" :error="e(error, 'brand')">
              <input :id="f.id" v-model="form.brand" autocomplete="off" :list="`${f.id}-options`" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
              <SuggestedValues :id="`${f.id}-options`" field="brand" />
            </FormField>
            <FormField v-slot="f" label="NCM" :error="e(error, 'ncm')"><input :id="f.id" v-model="form.ncm" inputmode="numeric" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          </div>
          <FormField v-slot="f" label="Descrição"><textarea :id="f.id" v-model="form.description" /></FormField>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Preço e estoque</legend>
        <div>
          <div class="grid pairs">
            <FormField v-slot="f" label="Preço (R$)" :error="e(error, 'price')" hint="Sem preço, não entra na venda.">
              <input :id="f.id" v-model="form.price" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-if="can('view_cost')" v-slot="f" label="Custo (R$)" :error="e(error, 'cost')" hint="Usado na margem. Só quem pode ver custo vê.">
              <input :id="f.id" v-model="form.cost" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Estoque mínimo" :error="e(error, 'min_stock')" hint="Avisa a hora de repor.">
              <input :id="f.id" v-model="form.min_stock" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
            <FormField v-slot="f" label="Reserva do balcão" :error="e(error, 'counter_reserve')" hint="Não vai para a venda online.">
              <input :id="f.id" v-model="form.counter_reserve" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
            </FormField>
          </div>
          <p class="muted">O estoque não muda aqui: use Entrada e saída ou o inventário.</p>
        </div>
      </fieldset>

      <fieldset class="section">
        <legend>Envio (venda online)</legend>
        <div>
          <label class="check"><input v-model="form.sell_online" type="checkbox" /> Vender online (exige preço, peso e as três medidas)</label>
          <div class="grid pairs">
            <FormField v-slot="f" label="Peso (kg)" :error="e(error, 'weight_kg')"><input :id="f.id" v-model="form.weight_kg" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Altura (cm)" :error="e(error, 'height_cm')"><input :id="f.id" v-model="form.height_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Largura (cm)" :error="e(error, 'width_cm')"><input :id="f.id" v-model="form.width_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
            <FormField v-slot="f" label="Comprimento (cm)" :error="e(error, 'length_cm')"><input :id="f.id" v-model="form.length_cm" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="id" class="section">
        <legend>Situação</legend>
        <label class="check"><input v-model="form.active" type="checkbox" /> Produto ativo (inativo some da venda e da contagem)</label>
      </fieldset>

      <div class="action-bar">
        <button type="button" @click="emit('cancel')">Cancelar</button>
        <button type="submit" class="primary" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar produto' }}</button>
      </div>
    </form>
  </LoadState>

  <AppDialog :open="creatingCategory" title="Cadastrar categoria" @close="creatingCategory = false">
    <form novalidate @submit.prevent="newCategory.trim() && createCategory()">
      <FormField v-slot="f" label="Nome da categoria" :error="categoryError || undefined">
        <input :id="f.id" v-model="newCategory" autocomplete="off" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <div class="dialog-footer">
        <button type="button" @click="creatingCategory = false">Cancelar</button>
        <button type="submit" class="primary" :disabled="busy || !newCategory.trim()">Criar e usar</button>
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
  padding-inline: 0;
}
/* Celular: número é curto, dois por linha; metade da rolagem. */
@media (max-width: 600px) {
  .pairs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pairs :deep(label) {
    font-size: 0.9rem; /* rótulo numa linha: os dois campos ficam na mesma altura */
  }
  .check + .pairs {
    margin-top: var(--space-2);
  }
}
.with-button {
  display: flex;
  gap: var(--space-2);
}
</style>
