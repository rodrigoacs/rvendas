<script setup>
import { ref } from 'vue';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import DiscardDialog from '../components/DiscardDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import { dateTime, fieldError as e } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useDiscard } from '../composables/useDiscard.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const { user: me, load: reloadSession } = useSession();
const list = useLoader(() => api.get('/users?per_page=200'));
const branches = useLoader(() => api.get('/branches'));
const permissions = useLoader(() => api.get('/users/permissions'));
const editing = ref(null); // { id?, name, login, role, branch_id, permissions, active, password }
const draft = useDiscard(editing);
const error = ref(null);

function edit(u) {
  error.value = null;
  editing.value = u
    ? { id: u.id, name: u.name, login: u.login, role: u.role, branch_id: u.branch_id, permissions: [...u.permissions], active: u.active, password: '' }
    : { name: '', login: '', role: 'operator', branch_id: branches.data.value?.[0]?.id, permissions: ['change_price', 'sell_without_stock', 'count'], password: '' };
}

const { busy, guard } = useBusy();
const save = guard(async () => {
  error.value = null;
  const { id, password, ...data } = editing.value;
  try {
    if (id) await api.patch(`/users/${id}`, { ...data, ...(password && { password }) });
    else await api.post('/users', { ...data, password });
    // Quem muda a própria loja vê a troca no topo da tela na hora.
    if (id === me.value?.id) await reloadSession({ force: true });
    editing.value = null;
    list.reload();
  } catch (x) {
    error.value = x;
  }
});
</script>

<template>
  <div class="page-header">
    <h1>Usuários</h1>
    <button type="button" class="primary" @click="edit()">Cadastrar usuário</button>
  </div>
  <LoadState :loading="list.loading.value && !list.data.value" :error="list.error.value" @retry="list.reload">
    <div class="table-scroll">
      <table v-stack="'Nome'">
        <thead><tr><th>Nome</th><th>Usuário</th><th>Papel</th><th>Loja</th><th class="wide-only">Desde</th><th><span class="visually-hidden">Editar</span></th></tr></thead>
        <tbody>
          <tr v-for="u in list.data.value?.items" :key="u.id">
            <td>{{ u.name }} <span v-if="!u.active" class="badge canceled">inativo</span><span v-if="u.id === me?.id" class="muted"> (você)</span></td>
            <td>{{ u.login }}</td>
            <td>{{ u.role === 'admin' ? 'Administrador' : `Operador · ${u.permissions.length}\u00a0${u.permissions.length === 1 ? 'permissão' : 'permissões'}` }}</td>
            <td>{{ u.branch_name }}</td>
            <td class="wide-only">{{ dateTime(u.created_at) }}</td>
            <td><button type="button" class="link" :aria-label="`Editar ${u.name}`" @click="edit(u)">Editar</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </LoadState>

  <AppDialog :open="!!editing" :title="editing?.id ? 'Editar usuário' : 'Cadastrar usuário'" :error="error" v-bind="draft.dialog">
    <form v-if="editing" novalidate @submit.prevent="save">
      <FormField v-slot="f" label="Nome" :error="e(error, 'name')"><input :id="f.id" v-model="editing.name" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      <FormField v-slot="f" label="Usuário (para entrar)" :error="e(error, 'login')" hint="Letras sem acento, números, ponto, hífen ou _. Ex.: joana"><input :id="f.id" v-model="editing.login" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="f.invalid" :aria-describedby="f.describedby" /></FormField>
      <FormField v-slot="f" label="Papel">
        <select :id="f.id" v-model="editing.role" :disabled="editing.id === me?.id">
          <option value="operator">Operador (vende e cadastra clientes, mais as permissões marcadas)</option>
          <option value="admin">Administrador (pode tudo, configura e cuida dos usuários)</option>
        </select>
      </FormField>
      <FormField v-slot="f" label="Loja" :error="e(error, 'branch_id')" hint="O operador vende e vê as vendas só desta loja. O administrador vê todas; as vendas dele saem por esta loja.">
        <select :id="f.id" v-model="editing.branch_id" :aria-invalid="f.invalid" :aria-describedby="f.describedby">
          <option v-for="b in branches.data.value" :key="b.id" :value="b.id">{{ b.name }}</option>
        </select>
      </FormField>
      <fieldset v-if="editing.role === 'operator'" class="permissions">
        <legend>O que pode fazer</legend>
        <p v-if="e(error, 'permissions')" class="error" role="alert">{{ e(error, 'permissions') }}</p>
        <label v-for="p in permissions.data.value" :key="p.code" class="check">
          <input v-model="editing.permissions" type="checkbox" :value="p.code" /> {{ p.name }}
        </label>
      </fieldset>
      <FormField v-slot="f" :label="editing.id ? 'Nova senha (deixe vazio para manter)' : 'Senha'" :error="e(error, 'password')" hint="Mínimo de 8 caracteres.">
        <input :id="f.id" v-model="editing.password" type="password" autocomplete="new-password" :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <label v-if="editing.id && editing.id !== me?.id" class="check"><input v-model="editing.active" type="checkbox" /> Pode entrar no sistema</label>
      <p v-if="editing.id" class="muted">Trocar a senha, o papel ou desativar desconecta a pessoa de todos os aparelhos.</p>
      <div class="dialog-footer">
        <button type="button" @click="draft.leave">Cancelar</button>
        <button type="submit" class="primary" :disabled="busy">Salvar usuário</button>
      </div>
    </form>
  </AppDialog>
  <DiscardDialog :open="draft.asking" @keep="draft.keep" @discard="draft.discard" />
</template>

<style scoped>
.permissions {
  margin: 0 0 var(--space-3);
  padding: 0;
  border: none;
}
.permissions legend {
  font-weight: 600;
  margin-bottom: var(--space-1);
}
</style>
