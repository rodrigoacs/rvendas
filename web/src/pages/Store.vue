<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { fieldError as e, phone } from '../composables/format.js';
import { useBrand } from '../composables/useBrand.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';

const FIELDS = ['trade_name', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format', 'logo', 'brand_color', 'accent_color', 'auto_print'];
const brand = useBrand();
const form = ref({});
const store = useLoader(async () => {
  const s = await api.get('/store');
  form.value = Object.fromEntries(FIELDS.map((k) => [k, s[k] ?? '']));
  return s;
});
const error = ref(null);
const ok = ref(false);
async function save() {
  error.value = null;
  ok.value = false;
  try {
    brand.set(await api.patch('/store', Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]))));
    ok.value = true;
  } catch (x) {
    error.value = x;
  }
}

// Prévia das cores da marca: só aplica o que já tem cara de cor; a API confere o contraste ao salvar.
const HEX = /^#[0-9a-fA-F]{6}$/;
const colorPreview = computed(() => ({
  ...(HEX.test(form.value.brand_color ?? '') && { '--primary': form.value.brand_color }),
  ...(HEX.test(form.value.accent_color ?? '') && { '--brand-accent': form.value.accent_color }),
}));

// Lojas (frentes de venda): cada uma com o endereço e o telefone que saem na notinha dela.
// Logo: reduzido aqui para no máximo 600 × 200 px (sobra para a notinha) e guardado como imagem.
const logoError = ref('');
async function pickLogo(event) {
  const file = event.target.files[0];
  event.target.value = '';
  logoError.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
    logoError.value = 'Use uma imagem PNG, JPG ou WebP.';
    return;
  }
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 600 / image.width, 200 / image.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    // PNG mantém o fundo transparente; foto grande demais vai em JPG.
    let url = canvas.toDataURL('image/png');
    if (url.length > 400_000) url = canvas.toDataURL('image/jpeg', 0.85);
    form.value.logo = url;
  } catch {
    logoError.value = 'Não deu para abrir esta imagem.';
  }
}

const branches = useLoader(() => api.get('/branches'));
const { busy, guard } = useBusy(); // um diálogo aberto por vez: uma trava serve para os três
const BRANCH_FIELDS = ['name', 'address', 'phone', 'whatsapp', 'legal_name', 'cnpj', 'receipt_format', 'receipt_footer'];
const branch = ref(null); // em edição: { id?, ...BRANCH_FIELDS }
const branchError = ref(null);
function editBranch(b) {
  branchError.value = null;
  branch.value = { id: b?.id, ...Object.fromEntries(BRANCH_FIELDS.map((k) => [k, b?.[k] ?? ''])) };
}
const saveBranch = guard(async () => {
  branchError.value = null;
  const { id, ...fields } = branch.value;
  const body = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === '' ? null : v]));
  try {
    if (id) await api.patch(`/branches/${id}`, body);
    else await api.post('/branches', body);
    branch.value = null;
    branches.reload();
  } catch (x) {
    branchError.value = x;
  }
});

// Formas de pagamento e condições: nome e regras valem para a empresa; ligada e taxa, para a loja escolhida.
const settingsBranch = ref(null);
const forBranch = (path) => () => (settingsBranch.value ? api.get(`${path}?branch_id=${settingsBranch.value}`) : []);
const methods = useLoader(forBranch('/payment-methods'), { watchSource: () => settingsBranch.value });
const terms = useLoader(forBranch('/price-terms'), { watchSource: () => settingsBranch.value });
watch(() => branches.data.value, (list) => (settingsBranch.value ??= list?.[0]?.id ?? null));
const branchName = computed(() => branches.data.value?.find((b) => b.id === settingsBranch.value)?.name ?? '');

const rowError = ref({});
const savedRow = ref('');
const KINDS = {
  method: { path: '/payment-methods', global: (m) => ({ name: m.name, requires_customer: m.requires_customer }), local: (m) => ({ active: m.active, fee_percent: m.fee_percent }) },
  term: { path: '/price-terms', global: (t) => ({ name: t.name, admin_only: t.admin_only }), local: (t) => ({ active: t.active }) },
};
async function saveRow(kind, row) {
  const { path, global, local } = KINDS[kind];
  const key = `${kind}-${row.code}`;
  rowError.value = {};
  savedRow.value = '';
  try {
    await api.patch(`${path}/${row.code}`, global(row));
    await api.patch(`${path}/${row.code}/branches/${settingsBranch.value}`, local(row));
    savedRow.value = key;
  } catch (x) {
    rowError.value = { [key]: x.fields ? Object.values(x.fields).join(' ') : x.message };
  }
}

// Ordem das formas na venda (a mesma em todas as lojas): as duas primeiras ligadas aparecem grandes.
const orderError = ref('');
async function move(index, delta) {
  const list = [...methods.data.value];
  [list[index], list[index + delta]] = [list[index + delta], list[index]];
  orderError.value = '';
  try {
    await api.put('/payment-methods/order', { codes: list.map((m) => m.code) });
    methods.data.value = list;
  } catch (x) {
    orderError.value = x.message;
  }
}

// Excluir apaga de todas as lojas. A API recusa o que alguma venda usou (a venda antiga perderia o nome).
const SYSTEM = { method: ['cash', 'signed_note'], term: ['cash'] };
const removing = ref(null); // { kind, row }
const removeError = ref('');
function startRemove(kind, row) {
  removeError.value = '';
  removing.value = { kind, row };
}
const confirmRemove = guard(async () => {
  const { kind, row } = removing.value;
  try {
    await api.delete(`${KINDS[kind].path}/${row.code}`);
    removing.value = null;
    (kind === 'method' ? methods : terms).reload();
  } catch (x) {
    removeError.value = x.message;
  }
});

// Cadastro de forma ou condição nova: entra ligada em todas as lojas.
const adding = ref(null); // { kind, name, requires_customer?, fee_percent?, admin_only? }
const addError = ref(null);
function startAdd(kind) {
  addError.value = null;
  adding.value = kind === 'method' ? { kind, name: '', requires_customer: false, fee_percent: '' } : { kind, name: '', admin_only: false };
}
const saveNew = guard(async () => {
  addError.value = null;
  const { kind, ...body } = adding.value;
  try {
    await api.post(KINDS[kind].path, { ...body, ...(body.fee_percent === '' && { fee_percent: 0 }) });
    adding.value = null;
    (kind === 'method' ? methods : terms).reload();
  } catch (x) {
    addError.value = x;
  }
});
</script>

<template>
  <h1>Empresa e lojas</h1>
  <LoadState :loading="store.loading.value" :error="store.error.value" @retry="store.reload">
    <form class="block form" novalidate @submit.prevent="save">
      <h2>Empresa</h2>
      <p class="muted">Saem na notinha de todas as lojas. A loja que preencher razão social, CNPJ, formato ou rodapé próprios usa os dela.</p>
      <p v-if="ok" class="notice ok" role="status">Dados da empresa salvos.</p>
      <p v-if="error && !error.fields" class="notice error" role="alert">{{ error.message }}</p>
      <div class="grid">
        <FormField v-slot="f" label="Nome fantasia" :error="e(error, 'trade_name')"><input :id="f.id" v-model="form.trade_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="Razão social" :error="e(error, 'legal_name')"><input :id="f.id" v-model="form.legal_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="CNPJ" :error="e(error, 'cnpj')"><input :id="f.id" v-model="form.cnpj" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <div class="logo-field">
        <FormField v-slot="f" label="Logo na notinha" hint="Sai na notinha em folha e no PDF. A térmica imprime só texto." :error="logoError || e(error, 'logo')">
          <input :id="f.id" type="file" accept="image/png,image/jpeg,image/webp" :aria-invalid="f.invalid" :aria-describedby="f.describedby" @change="pickLogo" />
        </FormField>
        <div v-if="form.logo" class="logo-preview">
          <img :src="form.logo" alt="Logo atual" />
          <button type="button" class="danger quiet" @click="form.logo = ''">Tirar o logo</button>
        </div>
      </div>
      <h3>Cores da marca</h3>
      <p class="muted">Tire as cores do logo. Em branco, valem as do RVendas. A cor principal pinta só o botão que conclui (Entrar, Receber, Finalizar, Imprimir notinha) e precisa ser escura o bastante para o texto branco.</p>
      <div class="grid">
        <FormField v-slot="f" label="Cor principal" hint="Ex.: #174398" :error="e(error, 'brand_color')">
          <input :id="f.id" v-model.trim="form.brand_color" placeholder="#4169e1" maxlength="7" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
        </FormField>
        <FormField v-slot="f" label="Cor de destaque" hint="Opcional. Aparece nas teclas de atalho, sobre a barra escura." :error="e(error, 'accent_color')">
          <input :id="f.id" v-model.trim="form.accent_color" placeholder="#f7ce23" maxlength="7" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
        </FormField>
      </div>
      <div class="color-preview" :style="colorPreview">
        <span class="button primary finish" aria-hidden="true">Finalizar venda</span>
        <span class="plate-sample" aria-hidden="true"><kbd>F10</kbd> Finalizar</span>
      </div>
      <div class="grid">
        <FormField v-slot="f" label="Formato padrão da notinha">
          <select :id="f.id" v-model="form.receipt_format"><option value="80mm">Impressora térmica 80mm</option><option value="a4">Folha A4</option></select>
        </FormField>
      </div>
      <label class="check"><input v-model="form.auto_print" type="checkbox" /> Imprimir a notinha sozinha ao finalizar a venda</label>
      <p class="muted">Vale na térmica 80mm, no computador com o programa de impressão aberto. Nos outros casos, o botão Imprimir continua na tela.</p>
      <FormField v-slot="f" label="Rodapé da notinha" hint="Ex.: troca em até 7 dias com a notinha." :error="e(error, 'receipt_footer')">
        <textarea :id="f.id" v-model="form.receipt_footer" :aria-describedby="f.describedby" />
      </FormField>
      <div class="action-bar">
        <button type="submit" class="primary">Salvar dados da empresa</button>
      </div>
    </form>
  </LoadState>

  <div class="page-header">
    <h2>Lojas</h2>
    <button type="button" @click="editBranch()">Adicionar loja</button>
  </div>
  <p class="muted">Estoque, preços e produtos são um só para todas. Vendas, caixa, formas de pagamento e condições são de cada loja.</p>
  <LoadState :loading="branches.loading.value" :error="branches.error.value" @retry="branches.reload">
    <div class="table-scroll">
      <table v-stack="'Loja'">
        <thead><tr><th>Loja</th><th class="wide-only">Endereço</th><th class="wide-only">Telefone</th><th><span class="visually-hidden">Editar</span></th></tr></thead>
        <tbody>
          <tr v-for="b in branches.data.value" :key="b.id">
            <td><strong>{{ b.name }}</strong></td>
            <td class="wide-only" :class="{ muted: !b.address }">{{ b.address || 'Sem endereço' }}</td>
            <td class="wide-only num">{{ phone(b.phone) }}<small v-if="b.whatsapp" class="muted"><br />WhatsApp {{ phone(b.whatsapp) }}</small></td>
            <td class="right"><button type="button" class="link" :aria-label="`Editar ${b.name}`" @click="editBranch(b)">Editar</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <AppDialog :open="!!branch" :title="branch?.id ? `Editar ${branch.name}` : 'Adicionar loja'" :error="branchError" @close="branch = null">
    <form v-if="branch" novalidate @submit.prevent="saveBranch">
      <FormField v-slot="f" label="Nome da loja" hint="Como a equipe chama a loja. Ex.: Centro." :error="e(branchError, 'name')">
        <input :id="f.id" v-model="branch.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <FormField v-slot="f" label="Endereço" :error="e(branchError, 'address')">
        <input :id="f.id" v-model="branch.address" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <div class="grid">
        <FormField v-slot="f" label="Telefone" :error="e(branchError, 'phone')"><input :id="f.id" v-model="branch.phone" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="WhatsApp" :error="e(branchError, 'whatsapp')"><input :id="f.id" v-model="branch.whatsapp" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <fieldset class="section receipt">
        <legend>Notinha desta loja</legend>
        <p class="muted">Em branco, vale o que está nos dados da empresa.</p>
        <div class="grid">
          <FormField v-slot="f" label="Razão social" :error="e(branchError, 'legal_name')"><input :id="f.id" v-model="branch.legal_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          <FormField v-slot="f" label="CNPJ" :error="e(branchError, 'cnpj')"><input :id="f.id" v-model="branch.cnpj" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        </div>
        <FormField v-slot="f" label="Formato da notinha">
          <select :id="f.id" v-model="branch.receipt_format"><option value="">O da empresa</option><option value="80mm">Impressora térmica 80mm</option><option value="a4">Folha A4</option></select>
        </FormField>
        <FormField v-slot="f" label="Rodapé da notinha" :error="e(branchError, 'receipt_footer')">
          <textarea :id="f.id" v-model="branch.receipt_footer" :aria-describedby="f.describedby" />
        </FormField>
      </fieldset>
      <div class="dialog-footer">
        <button type="button" @click="branch = null">Cancelar</button>
        <button type="submit" class="primary" :disabled="busy">Salvar loja</button>
      </div>
    </form>
  </AppDialog>

  <div class="page-header settings-header">
    <h2>Formas de pagamento e condições</h2>
    <div class="field inline">
      <label for="settings-branch">Loja</label>
      <select id="settings-branch" v-model="settingsBranch">
        <option v-for="b in branches.data.value" :key="b.id" :value="b.id">{{ b.name }}</option>
      </select>
    </div>
  </div>
  <p class="muted">Nome e regras valem para todas as lojas. Ligada e taxa valem só para a loja {{ branchName }}. O que fica desligado some da venda nesta loja. Excluir apaga de todas as lojas, e só vale para o que nenhuma venda usou.</p>

  <div class="page-header">
    <h3>Formas de pagamento</h3>
    <button type="button" @click="startAdd('method')">Adicionar forma de pagamento</button>
  </div>
  <p class="muted">A ordem vale para todas as lojas: as duas primeiras ligadas aparecem grandes na venda.</p>
  <p v-if="orderError" class="notice error" role="alert">{{ orderError }}</p>
  <LoadState :loading="methods.loading.value && !methods.data.value" :error="methods.error.value" @retry="methods.reload">
    <div class="table-scroll">
      <table v-stack="'Nome'">
        <thead><tr><th>Ordem</th><th>Nome</th><th>Exige cliente</th><th>Taxa (%)</th><th>Ligada</th><th><span class="visually-hidden">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="(m, i) in methods.data.value" :key="m.code">
            <td class="order-cell">
              <button type="button" class="order-move" :disabled="i === 0" :aria-label="`Subir ${m.name}`" @click="move(i, -1)">↑</button>
              <button type="button" class="order-move" :disabled="i === methods.data.value.length - 1" :aria-label="`Descer ${m.name}`" @click="move(i, 1)">↓</button>
            </td>
            <td><input v-model="m.name" :aria-label="`Nome da forma ${m.code}`" /></td>
            <td><input v-model="m.requires_customer" type="checkbox" :aria-label="`${m.name} exige cliente`" /></td>
            <td><input v-model="m.fee_percent" class="short" inputmode="decimal" :aria-label="`Taxa de ${m.name} na loja ${branchName}`" /></td>
            <td><input v-model="m.active" type="checkbox" :aria-label="`${m.name} ligada na loja ${branchName}`" /></td>
            <td>
              <button type="button" @click="saveRow('method', m)">Salvar</button>
              <span v-if="savedRow === `method-${m.code}`" class="saved" role="status"> Salvo.</span>
              <button v-if="!SYSTEM.method.includes(m.code)" type="button" class="link destructive" @click="startRemove('method', m)">Excluir</button>
              <span v-if="rowError[`method-${m.code}`]" class="negative-value" role="alert"> {{ rowError[`method-${m.code}`] }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <div class="page-header">
    <h3>Condições de preço</h3>
    <button type="button" @click="startAdd('term')">Adicionar condição</button>
  </div>
  <p class="muted">Condição restrita só aparece na venda para quem tem a permissão de desconto acima do limite.</p>
  <LoadState :loading="terms.loading.value && !terms.data.value" :error="terms.error.value" @retry="terms.reload">
    <div class="table-scroll">
      <table v-stack="'Nome'">
        <thead><tr><th>Nome</th><th>Restrita</th><th>Ligada</th><th><span class="visually-hidden">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="t in terms.data.value" :key="t.code">
            <td><input v-model="t.name" :aria-label="`Nome da condição ${t.code}`" /></td>
            <td><input v-model="t.admin_only" type="checkbox" :aria-label="`${t.name} restrita`" /></td>
            <td><input v-model="t.active" type="checkbox" :disabled="t.code === 'cash'" :aria-label="`${t.name} ligada na loja ${branchName}`" /></td>
            <td>
              <button type="button" @click="saveRow('term', t)">Salvar</button>
              <span v-if="savedRow === `term-${t.code}`" class="saved" role="status"> Salvo.</span>
              <button v-if="!SYSTEM.term.includes(t.code)" type="button" class="link destructive" @click="startRemove('term', t)">Excluir</button>
              <span v-if="rowError[`term-${t.code}`]" class="negative-value" role="alert"> {{ rowError[`term-${t.code}`] }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <AppDialog :open="!!removing" :title="`Excluir ${removing?.row.name}?`" :error="removeError" @close="removing = null">
    <div v-if="removing">
      <p v-if="removing.kind === 'method'">A forma de pagamento sai de todas as lojas.</p>
      <p v-else>A condição sai de todas as lojas, e os preços dos produtos nela são apagados.</p>
      <p class="muted">Se alguma venda já usou, ela não é excluída: desligue nas lojas.</p>
      <div class="dialog-footer">
        <button type="button" @click="removing = null">Voltar</button>
        <button type="button" class="danger" :disabled="busy" @click="confirmRemove">{{ removing.kind === 'method' ? 'Excluir forma de pagamento' : 'Excluir condição' }}</button>
      </div>
    </div>
  </AppDialog>

  <AppDialog :open="!!adding" :title="adding?.kind === 'method' ? 'Adicionar forma de pagamento' : 'Adicionar condição'" :error="addError" @close="adding = null">
    <form v-if="adding" novalidate @submit.prevent="saveNew">
      <FormField v-slot="f" label="Nome" :hint="adding.kind === 'method' ? 'Ex.: Boleto' : 'Ex.: Cartão 18x'" :error="e(addError, 'name')">
        <input :id="f.id" v-model="adding.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <template v-if="adding.kind === 'method'">
        <FormField v-slot="f" label="Taxa (%)" hint="Entra ligada em todas as lojas com esta taxa; ajuste loja por loja depois." :error="e(addError, 'fee_percent')">
          <input :id="f.id" v-model="adding.fee_percent" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
        </FormField>
        <label class="check"><input v-model="adding.requires_customer" type="checkbox" /> Exige cliente na venda (o cliente paga depois)</label>
      </template>
      <label v-else class="check"><input v-model="adding.admin_only" type="checkbox" /> Restrita (só para quem pode dar desconto acima do limite)</label>
      <div class="dialog-footer">
        <button type="button" @click="adding = null">Cancelar</button>
        <button type="submit" class="primary" :disabled="busy">{{ adding.kind === 'method' ? 'Adicionar forma de pagamento' : 'Adicionar condição' }}</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
/* A notinha é o segundo grupo do formulário da loja: mantém a linha que o separa dos dados da loja. */
fieldset.section.receipt {
  border-top: 1px solid var(--border-light);
  padding-top: var(--space-3);
}
.color-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.color-preview .button {
  cursor: default;
}
.plate-sample {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--target);
  padding: 0 var(--space-3);
  border-radius: var(--radius-control);
  background: var(--plate);
  color: var(--on-plate);
  font-weight: 600;
}
.plate-sample kbd {
  font: inherit;
  color: var(--brand-accent);
}
.order-cell {
  white-space: nowrap;
}
.order-move {
  min-width: var(--target);
  padding: 0;
}
.order-move + .order-move {
  margin-left: var(--space-1);
}
.form {
  max-width: 56rem;
}
.short {
  width: 6rem;
  text-align: right;
}
.saved {
  color: var(--ok);
}
.inline {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
.inline label {
  margin: 0;
}
.logo-field {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: var(--space-3);
}
.logo-preview {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.logo-preview img {
  height: 48px;
  max-width: 180px;
  object-fit: contain;
  background: var(--surface);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-control);
  padding: 4px;
}
</style>
