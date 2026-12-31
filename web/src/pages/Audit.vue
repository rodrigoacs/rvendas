<script setup>
// Auditoria (só admin): cada linha criada, alterada ou apagada no sistema, com quem fez, quando, de onde
// e o antes e depois de cada campo. O registro é do próprio banco (audit_log) e não se altera.
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import AppSelect from '../components/AppSelect.vue';
import FilterBar from '../components/FilterBar.vue';
import LoadState from '../components/LoadState.vue';
import { ACTIONS, ENTITIES, FIELDS, PARTS, exactTime, fieldName, fieldValue } from '../composables/audit.js';
import { shortDateTime } from '../composables/format.js';
import { PERIODS, usePeriods } from '../composables/periods.js';
import { useLoader } from '../composables/useLoader.js';

const route = useRoute();
const router = useRouter();
const filters = reactive({ q: '', entity: '', action: '', field: '', user_id: '', from: '', to: '' });
const { period, pick: pickPeriod, name: periodName } = usePeriods(filters);

// Recorte vindo de um link (?product_id=, ?operation=...): um produto só, ou tudo da mesma ação.
// Vale para todas as datas; sem recorte, a tela abre nos últimos 7 dias.
const SCOPES = ['product_id', 'entity_id', 'operation'];
const scope = computed(() => Object.fromEntries(SCOPES.filter((k) => route.query[k]).map((k) => [k, route.query[k]])));
const scoped = computed(() => Object.keys(scope.value).length > 0);
function start() {
  const week = { from: PERIODS[2].from(), to: PERIODS[2].to() };
  Object.assign(filters, { q: '', action: '', field: '', user_id: '', from: '', to: '' }, { entity: route.query.entity ?? '' }, !scoped.value && week);
}
start();

const all = { value: '', label: 'Todos' };
const byLabel = (a, b) => a.label.localeCompare(b.label, 'pt-BR');
const entityOptions = [all, ...Object.entries(ENTITIES).map(([value, { name }]) => ({ value, label: name }))];
const actionOptions = [{ value: '', label: 'Todas' }, ...Object.entries(ACTIONS).map(([value, label]) => ({ value, label }))];
const fieldOptions = [all, ...Object.entries(FIELDS).map(([value, label]) => ({ value, label })).sort(byLabel)];
const users = useLoader(() => api.get('/users?per_page=200'));
const userOptions = computed(() => [
  all,
  ...(users.data.value?.items ?? []).map((u) => ({ value: u.id, label: u.name })),
  { value: 'system', label: 'Sistema (sem usuário)' },
]);

const PER_PAGE = 50;
const page = ref(1);
const items = ref([]);
const list = useLoader(
  async () => {
    const chosen = Object.entries(filters).filter(([, v]) => v);
    const r = await api.get(`/audit?${new URLSearchParams({ ...Object.fromEntries(chosen), ...scope.value, page: page.value, per_page: PER_PAGE })}`);
    items.value = page.value === 1 ? r.items : [...items.value, ...r.items];
    return r;
  },
  { watchSource: () => [{ ...filters }, scope.value, page.value], delay: 250 },
);
watch(filters, () => (page.value = 1));
watch(scope, () => {
  page.value = 1;
  viewing.value = null;
  start();
});

const viewing = ref(null);
const SHOWN = 3;
const author = (item) => item.user ?? 'Sistema';
const what = (item) => `${ACTIONS[item.action]} ${PARTS[item.table_name] ?? item.table_name}`;
const which = (item) => item.context.map((c) => fieldValue(c.field, c.value)).join(', ');
// Na ordem da tabela de nomes (o que importa primeiro), com o campo filtrado na frente.
const ORDER = Object.keys(FIELDS);
const rank = ({ field }) => (field === filters.field ? -1 : ORDER.includes(field) ? ORDER.indexOf(field) : ORDER.length);
const sorted = (item) => [...item.changes].sort((a, b) => rank(a) - rank(b));
const value = (item, change, side) => fieldValue(change.field, change[side], item.table_name);
const link = (item) => ENTITIES[item.entity]?.route && { name: ENTITIES[item.entity].route, params: { id: item.entity_id } };
</script>

<template>
  <h1>Auditoria</h1>
  <p class="muted intro">Tudo que foi criado, alterado ou apagado no sistema, com quem fez e o valor de antes e depois. O registro é automático e ninguém edita nem apaga.</p>

  <p v-if="scoped" class="scope" role="status">
    <span>{{ scope.operation ? 'Mostrando só o que mudou em uma mesma ação.' : `Mostrando só: ${scope.product_id ? 'um produto e as vendas e contagens dele' : 'um cadastro'}, em todas as datas.` }}</span>
    <UButton icon="i-lucide-x" @click="router.push({ name: 'audit' })">Ver tudo</UButton>
  </p>

  <FilterBar role="search" collapsed>
    <template #main>
      <div class="field search">
        <label for="au-q" class="visually-hidden">Buscar nome, código ou valor</label>
        <UInput id="au-q" v-model="filters.q" icon="i-lucide-search" type="search" placeholder="Nome, código ou valor" />
      </div>
      <div class="segmented periods" role="group" aria-label="Período">
        <UButton v-for="p in PERIODS" :key="p.label" variant="segment" :aria-pressed="period === p" @click="pickPeriod(p)">{{ p.label }}</UButton>
      </div>
    </template>
    <div class="field"><label for="au-user">Quem fez</label><AppSelect id="au-user" v-model="filters.user_id" :items="userOptions" /></div>
    <div class="field"><label for="au-entity">Cadastro</label><AppSelect id="au-entity" v-model="filters.entity" :items="entityOptions" /></div>
    <div class="field"><label for="au-action">Ação</label><AppSelect id="au-action" v-model="filters.action" :items="actionOptions" /></div>
    <div class="field"><label for="au-field">Campo que mudou</label><AppSelect id="au-field" v-model="filters.field" :items="fieldOptions" /></div>
    <div class="field"><label for="au-from">De</label><UInput id="au-from" v-model="filters.from" type="date" :data-uncounted="period ? '' : undefined" /></div>
    <div class="field"><label for="au-to">Até</label><UInput id="au-to" v-model="filters.to" type="date" :data-uncounted="period ? '' : undefined" /></div>
  </FilterBar>

  <LoadState
    :loading="list.loading.value && page === 1"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="`Nenhuma mudança com esses filtros em ${periodName.toLowerCase()}.`"
    @retry="list.reload"
  >
    <p class="muted count">{{ list.data.value?.total.toLocaleString('pt-BR') }} {{ list.data.value?.total === 1 ? 'mudança' : 'mudanças' }}</p>
    <div class="list-card">
      <div class="table-scroll">
        <table v-stack="'Cadastro'">
          <thead>
            <tr><th>Quando</th><th>Cadastro</th><th>Ação</th><th>O que mudou</th><th>Quem</th><th><span class="visually-hidden">Detalhes</span></th></tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td class="nowrap" :title="exactTime(item.at)">{{ shortDateTime(item.at) }}</td>
              <td>
                <RouterLink v-if="link(item)" :to="link(item)">{{ item.label }}</RouterLink>
                <template v-else>{{ item.label }}</template>
              </td>
              <td>{{ what(item) }}<template v-if="item.context.length"><br /><small class="muted">{{ which(item) }}</small></template></td>
              <td>
                <ul class="changes">
                  <li v-for="c in sorted(item).slice(0, SHOWN)" :key="c.field">
                    <span class="muted">{{ fieldName(c.field) }}:</span>
                    <template v-if="item.action === 'update'">
                      {{ ' ' }}<del>{{ value(item, c, 'before') }}</del> <span class="visually-hidden">passou para</span><span aria-hidden="true">→</span> <ins>{{ value(item, c, 'after') }}</ins>
                    </template>
                    <template v-else>{{ ' ' }}{{ value(item, c, item.action === 'insert' ? 'after' : 'before') }}</template>
                  </li>
                  <li v-if="item.changes.length > SHOWN" class="muted">e mais {{ item.changes.length - SHOWN }}</li>
                </ul>
              </td>
              <td class="cell-name" :title="author(item)">{{ author(item) }}</td>
              <td><UButton variant="link" :aria-label="`Detalhes: ${what(item)}, ${item.label}`" @click="viewing = item">Detalhes</UButton></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p v-if="items.length < (list.data.value?.total ?? 0)" class="load-more">
      <UButton :disabled="list.loading.value" @click="page++">
        {{ list.loading.value ? 'Carregando...' : `Carregar mais (${list.data.value.total - items.length})` }}
      </UButton>
    </p>
  </LoadState>

  <AppDialog :open="!!viewing" title="Mudança" wide @close="viewing = null">
    <template v-if="viewing">
      <div class="page-header">
        <h2>{{ viewing.label }}</h2>
        <div class="actions">
          <UButton v-if="viewing.operation" :to="{ name: 'audit', query: { operation: viewing.operation } }">Ver tudo desta ação</UButton>
          <UButton v-if="viewing.entity_id" :to="{ name: 'audit', query: { entity: viewing.entity, entity_id: viewing.entity_id } }">Histórico deste cadastro</UButton>
        </div>
      </div>
      <dl class="facts">
        <div><dt>Quando</dt><dd>{{ exactTime(viewing.at) }}</dd></div>
        <div><dt>Quem</dt><dd>{{ author(viewing) }}</dd></div>
        <div><dt>Ação</dt><dd>{{ what(viewing) }}</dd></div>
        <div v-for="c in viewing.context" :key="c.field"><dt>{{ fieldName(c.field) }}</dt><dd>{{ fieldValue(c.field, c.value) }}</dd></div>
      </dl>
      <section>
        <h3>Campos</h3>
        <div class="table-scroll">
          <table v-stack="'Campo'">
            <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>
              <tr v-for="c in sorted(viewing)" :key="c.field">
                <td>{{ fieldName(c.field) }}</td>
                <td class="long">{{ value(viewing, c, 'before') }}</td>
                <td class="long">{{ value(viewing, c, 'after') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h3>De onde</h3>
        <dl v-if="viewing.request" class="facts">
          <div><dt>Endereço IP</dt><dd>{{ viewing.ip }}</dd></div>
          <div><dt>Chamada ao sistema</dt><dd>{{ viewing.request }}</dd></div>
          <div class="wide"><dt>Navegador e aparelho</dt><dd>{{ viewing.user_agent }}</dd></div>
        </dl>
        <p v-else class="muted">Feito direto no servidor (importação, script ou atualização do sistema), sem usuário da tela.</p>
      </section>
    </template>
  </AppDialog>
</template>

<style scoped>
.intro {
  max-width: 65ch;
}
.scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.count {
  margin: 0 0 var(--space-2);
}
.nowrap {
  white-space: nowrap;
}
.changes {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-wrap: anywhere;
}
.changes del {
  color: var(--text-muted);
}
.changes ins {
  font-weight: 600;
  text-decoration: none;
}
.facts + section,
section + section {
  margin-top: var(--space-4);
}
.long {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
