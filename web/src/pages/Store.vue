<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../api/client.js';
import AppCheckbox from '../components/AppCheckbox.vue';
import AppDialog from '../components/AppDialog.vue';
import AppNotice from '../components/AppNotice.vue';
import AppSelect from '../components/AppSelect.vue';
import DiscardDialog from '../components/DiscardDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { fieldError as e, phone } from '../composables/format.js';
import { useBrand } from '../composables/useBrand.js';
import { contentBox } from '../composables/logo.js';
import { useBusy } from '../composables/useBusy.js';
import { useDiscard } from '../composables/useDiscard.js';
import { useLoader } from '../composables/useLoader.js';

const FIELDS = ['trade_name', 'legal_name', 'cnpj', 'receipt_footer', 'receipt_format', 'logo', 'auto_print'];
const FORMATS = [{ value: '80mm', label: 'Impressora térmica 80mm' }, { value: 'a4', label: 'Folha A4' }];
const brand = useBrand();
const form = ref({});
const store = useLoader(async () => {
  const s = await api.get('/store');
  form.value = Object.fromEntries(FIELDS.map((k) => [k, s[k] ?? '']));
  return s;
});
const error = ref(null);
const ok = ref(false);
const { busy: saving, guard: guardSave } = useBusy();
const save = guardSave(async () => {
  error.value = null;
  ok.value = false;
  try {
    brand.set(await api.patch('/store', Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]))));
    ok.value = true;
  } catch (x) {
    error.value = x;
  }
});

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
    // Corta a margem em branco antes de reduzir: o desenho ocupa o espaço todo do logo.
    const source = new OffscreenCanvas(image.width, image.height).getContext('2d');
    source.drawImage(image, 0, 0);
    const box = contentBox(source.getImageData(0, 0, image.width, image.height).data, image.width, image.height);
    const scale = Math.min(1, 600 / box.width, 200 / box.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    canvas.getContext('2d').drawImage(image, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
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
const branchDraft = useDiscard(branch);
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
const branchOptions = computed(() => (branches.data.value ?? []).map((b) => ({ value: b.id, label: b.name })));
const branchName = computed(() => branches.data.value?.find((b) => b.id === settingsBranch.value)?.name ?? '');

const rowError = ref({});
const savedRow = ref('');
const savingRow = ref(''); // uma linha por vez: as outras esperam
const KINDS = {
  method: { path: '/payment-methods', global: (m) => ({ name: m.name, requires_customer: m.requires_customer }), local: (m) => ({ active: m.active, fee_percent: m.fee_percent }) },
  term: { path: '/price-terms', global: (t) => ({ name: t.name, admin_only: t.admin_only }), local: (t) => ({ active: t.active }) },
};
async function saveRow(kind, row) {
  const { path, global, local } = KINDS[kind];
  const key = `${kind}-${row.code}`;
  if (savingRow.value) return;
  savingRow.value = key;
  rowError.value = {};
  savedRow.value = '';
  try {
    await api.patch(`${path}/${row.code}`, global(row));
    await api.patch(`${path}/${row.code}/branches/${settingsBranch.value}`, local(row));
    savedRow.value = key;
  } catch (x) {
    rowError.value = { [key]: x.fields ? Object.values(x.fields).join(' ') : x.message };
  } finally {
    savingRow.value = '';
  }
}

// Ordem das formas na venda (a mesma em todas as lojas): as duas primeiras ligadas aparecem grandes.
const orderError = ref('');
// guard: no clique rápido, a segunda troca partiria da ordem velha e gravaria a errada.
const move = guard(async (index, delta) => {
  const list = [...methods.data.value];
  [list[index], list[index + delta]] = [list[index + delta], list[index]];
  orderError.value = '';
  try {
    await api.put('/payment-methods/order', { codes: list.map((m) => m.code) });
    methods.data.value = list;
  } catch (x) {
    orderError.value = x.message;
  }
});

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
const addDraft = useDiscard(adding);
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
    <form class="block-box form" novalidate @submit.prevent="save">
      <h2>Empresa</h2>
      <p class="muted">Saem na notinha de todas as lojas. A loja que preencher razão social, CNPJ, formato ou rodapé próprios usa os dela.</p>
      <AppNotice v-if="ok" type="ok" role="status">Dados da empresa salvos.</AppNotice>
      <AppNotice v-if="error && !error.fields" type="error" role="alert">{{ error.message }}</AppNotice>
      <div class="grid">
        <FormField v-slot="f" label="Nome fantasia" :error="e(error, 'trade_name')"><UInput :id="f.id" v-model="form.trade_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="Razão social" :error="e(error, 'legal_name')"><UInput :id="f.id" v-model="form.legal_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="CNPJ" :error="e(error, 'cnpj')"><UInput :id="f.id" v-model="form.cnpj" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <div class="logo-field">
        <FormField v-slot="f" label="Logo na notinha" hint="Sai na notinha em folha e no PDF. A térmica imprime só texto." :error="logoError || e(error, 'logo')">
          <UInput :id="f.id" type="file" accept="image/png,image/jpeg,image/webp" :aria-invalid="f.invalid" :aria-describedby="f.describedby" @change="pickLogo" />
        </FormField>
        <div v-if="form.logo" class="logo-preview">
          <img :src="form.logo" alt="Logo atual" />
          <UButton color="error" variant="ghost" @click="form.logo = ''">Tirar o logo</UButton>
        </div>
      </div>
      <div class="grid">
        <FormField v-slot="f" label="Formato padrão da notinha">
          <AppSelect :id="f.id" v-model="form.receipt_format" :items="FORMATS" />
        </FormField>
      </div>
      <AppCheckbox v-model="form.auto_print">Imprimir a notinha sozinha ao finalizar a venda</AppCheckbox>
      <p class="muted">Vale na térmica 80mm, no computador com o programa de impressão aberto. Nos outros casos, o botão Imprimir continua na tela.</p>
      <FormField v-slot="f" label="Rodapé da notinha" hint="Ex.: troca em até 7 dias com a notinha." :error="e(error, 'receipt_footer')">
        <UTextarea :id="f.id" v-model="form.receipt_footer" :aria-describedby="f.describedby" />
      </FormField>
      <div class="action-bar">
        <UButton type="submit" color="primary" variant="solid" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar dados da empresa' }}</UButton>
      </div>
    </form>
  </LoadState>

  <div class="page-header">
    <h2>Lojas</h2>
    <UButton @click="editBranch()">Adicionar loja</UButton>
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
            <td class="right"><UButton variant="link" :aria-label="`Editar ${b.name}`" @click="editBranch(b)">Editar</UButton></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <AppDialog :open="!!branch" :title="branch?.id ? `Editar ${branch.name}` : 'Adicionar loja'" :error="branchError" v-bind="branchDraft.dialog">
    <form v-if="branch" novalidate @submit.prevent="saveBranch">
      <FormField v-slot="f" label="Nome da loja" hint="Como a equipe chama a loja. Ex.: Centro." :error="e(branchError, 'name')">
        <UInput :id="f.id" v-model="branch.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <FormField v-slot="f" label="Endereço" :error="e(branchError, 'address')">
        <UInput :id="f.id" v-model="branch.address" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <div class="grid">
        <FormField v-slot="f" label="Telefone" :error="e(branchError, 'phone')"><UInput :id="f.id" v-model="branch.phone" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        <FormField v-slot="f" label="WhatsApp" :error="e(branchError, 'whatsapp')"><UInput :id="f.id" v-model="branch.whatsapp" type="tel" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      </div>
      <fieldset class="section receipt">
        <legend>Notinha desta loja</legend>
        <p class="muted">Em branco, vale o que está nos dados da empresa.</p>
        <div class="grid">
          <FormField v-slot="f" label="Razão social" :error="e(branchError, 'legal_name')"><UInput :id="f.id" v-model="branch.legal_name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
          <FormField v-slot="f" label="CNPJ" :error="e(branchError, 'cnpj')"><UInput :id="f.id" v-model="branch.cnpj" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
        </div>
        <FormField v-slot="f" label="Formato da notinha">
          <AppSelect :id="f.id" v-model="branch.receipt_format" :items="[{ value: '', label: 'O da empresa' }, ...FORMATS]" />
        </FormField>
        <FormField v-slot="f" label="Rodapé da notinha" :error="e(branchError, 'receipt_footer')">
          <UTextarea :id="f.id" v-model="branch.receipt_footer" :aria-describedby="f.describedby" />
        </FormField>
      </fieldset>
      <div class="dialog-footer">
        <UButton @click="branchDraft.leave">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="busy">Salvar loja</UButton>
      </div>
    </form>
  </AppDialog>
  <DiscardDialog :open="branchDraft.asking" @keep="branchDraft.keep" @discard="branchDraft.discard" />

  <div class="page-header settings-header">
    <h2>Pagamento e condições</h2>
    <div class="field inline-box">
      <label for="settings-branch">Loja</label>
      <AppSelect id="settings-branch" v-model="settingsBranch" class="branch-pick" :items="branchOptions" />
    </div>
  </div>
  <p class="muted">Nome e regras valem para todas as lojas. Ligada e taxa valem só para a loja {{ branchName }}. O que fica desligado some da venda nesta loja. Excluir apaga de todas as lojas, e só vale para o que nenhuma venda usou.</p>

  <div class="page-header">
    <h3>Formas de pagamento</h3>
    <UButton @click="startAdd('method')">Adicionar forma de pagamento</UButton>
  </div>
  <p class="muted">A ordem vale para todas as lojas: as duas primeiras ligadas aparecem grandes na venda.</p>
  <AppNotice v-if="orderError" type="error" role="alert">{{ orderError }}</AppNotice>
  <LoadState :loading="methods.loading.value && !methods.data.value" :error="methods.error.value" @retry="methods.reload">
    <div class="table-scroll">
      <table v-stack="'Nome'">
        <thead><tr><th>Ordem</th><th>Nome</th><th>Exige cliente</th><th>Taxa (%)</th><th>Ligada</th><th><span class="visually-hidden">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="(m, i) in methods.data.value" :key="m.code">
            <td class="order-cell">
              <UButton class="order-move" :disabled="i === 0" :aria-label="`Subir ${m.name}`" @click="move(i, -1)">↑</UButton>
              <UButton class="order-move" :disabled="i === methods.data.value.length - 1" :aria-label="`Descer ${m.name}`" @click="move(i, 1)">↓</UButton>
            </td>
            <td><UInput v-model="m.name" :aria-label="`Nome da forma ${m.code}`" /></td>
            <td><AppCheckbox v-model="m.requires_customer" :aria-label="`${m.name} exige cliente`" /></td>
            <td><UInput v-model="m.fee_percent" class="short" :ui="{ base: 'text-right' }" inputmode="decimal" :aria-label="`Taxa de ${m.name} na loja ${branchName}`" /></td>
            <td><AppCheckbox v-model="m.active" :aria-label="`${m.name} ligada na loja ${branchName}`" /></td>
            <td>
              <UButton :disabled="!!savingRow" @click="saveRow('method', m)">{{ savingRow === `method-${m.code}` ? 'Salvando...' : 'Salvar' }}</UButton>
              <span v-if="savedRow === `method-${m.code}`" class="saved" role="status"> Salvo.</span>
              <UButton v-if="!SYSTEM.method.includes(m.code)" color="error" variant="link" @click="startRemove('method', m)">Excluir</UButton>
              <span v-if="rowError[`method-${m.code}`]" class="negative-value" role="alert"> {{ rowError[`method-${m.code}`] }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <div class="page-header">
    <h3>Condições de preço</h3>
    <UButton @click="startAdd('term')">Adicionar condição</UButton>
  </div>
  <p class="muted">Condição restrita só aparece na venda para quem tem a permissão de desconto acima do limite.</p>
  <LoadState :loading="terms.loading.value && !terms.data.value" :error="terms.error.value" @retry="terms.reload">
    <div class="table-scroll">
      <table v-stack="'Nome'">
        <thead><tr><th>Nome</th><th>Restrita</th><th>Ligada</th><th><span class="visually-hidden">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="t in terms.data.value" :key="t.code">
            <td><UInput v-model="t.name" :aria-label="`Nome da condição ${t.code}`" /></td>
            <td><AppCheckbox v-model="t.admin_only" :aria-label="`${t.name} restrita`" /></td>
            <td><AppCheckbox v-model="t.active" :disabled="t.code === 'cash'" :aria-label="`${t.name} ligada na loja ${branchName}`" /></td>
            <td>
              <UButton :disabled="!!savingRow" @click="saveRow('term', t)">{{ savingRow === `term-${t.code}` ? 'Salvando...' : 'Salvar' }}</UButton>
              <span v-if="savedRow === `term-${t.code}`" class="saved" role="status"> Salvo.</span>
              <UButton v-if="!SYSTEM.term.includes(t.code)" color="error" variant="link" @click="startRemove('term', t)">Excluir</UButton>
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
        <UButton @click="removing = null">Voltar</UButton>
        <UButton color="error" :disabled="busy" @click="confirmRemove">{{ removing.kind === 'method' ? 'Excluir forma de pagamento' : 'Excluir condição' }}</UButton>
      </div>
    </div>
  </AppDialog>

  <AppDialog :open="!!adding" :title="adding?.kind === 'method' ? 'Adicionar forma de pagamento' : 'Adicionar condição'" :error="addError" v-bind="addDraft.dialog">
    <form v-if="adding" novalidate @submit.prevent="saveNew">
      <FormField v-slot="f" label="Nome" :hint="adding.kind === 'method' ? 'Ex.: Boleto' : 'Ex.: Cartão 18x'" :error="e(addError, 'name')">
        <UInput :id="f.id" v-model="adding.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <template v-if="adding.kind === 'method'">
        <FormField v-slot="f" label="Taxa (%)" hint="Entra ligada em todas as lojas com esta taxa; ajuste loja por loja depois." :error="e(addError, 'fee_percent')">
          <UInput :id="f.id" v-model="adding.fee_percent" inputmode="decimal" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
        </FormField>
        <AppCheckbox v-model="adding.requires_customer">Exige cliente na venda (o cliente paga depois)</AppCheckbox>
      </template>
      <AppCheckbox v-else v-model="adding.admin_only">Restrita (só para quem pode dar desconto acima do limite)</AppCheckbox>
      <div class="dialog-footer">
        <UButton @click="addDraft.leave">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="busy">{{ adding.kind === 'method' ? 'Adicionar forma de pagamento' : 'Adicionar condição' }}</UButton>
      </div>
    </form>
  </AppDialog>
  <DiscardDialog :open="addDraft.asking" @keep="addDraft.keep" @discard="addDraft.discard" />
</template>

<style scoped>
/* A notinha é o segundo grupo do formulário da loja: mantém a linha que o separa dos dados da loja. */
fieldset.section.receipt {
  border-top: 1px solid var(--border-light);
  padding-top: var(--space-3);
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
}
.saved {
  color: var(--ok);
}
.inline-box {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}
.inline-box :deep(.branch-pick) {
  min-width: 10rem;
}
.inline-box label {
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
