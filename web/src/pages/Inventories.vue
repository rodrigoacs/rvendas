<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import AppBadge from '../components/AppBadge.vue';
import AppDialog from '../components/AppDialog.vue';
import FormField from '../components/FormField.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { INVENTORY_STATUS, dateTime } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const router = useRouter();
const { can } = useSession();
const page = ref(1);
const list = useLoader(() => api.get(`/inventories?page=${page.value}`), { watchSource: () => page.value });
const opening = ref(false);
const description = ref('');
const error = ref('');

const { busy, guard } = useBusy();
const open = guard(async () => {
  error.value = '';
  try {
    const inv = await api.post('/inventories', { description: description.value || null });
    router.push({ name: 'inventory', params: { id: inv.id } });
  } catch (x) {
    error.value = x.message;
  }
});
const hasOpen = () => list.data.value?.items.some((i) => i.status === 'open');
</script>

<template>
  <div class="page-header">
    <h1>Inventários</h1>
    <UButton v-if="can('manage_inventory') && list.data.value && !hasOpen()" color="primary" variant="solid" @click="(error = ''), (opening = true)">Abrir inventário</UButton>
  </div>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="list.data.value?.total === 0"
    :empty-message="can('manage_inventory') ? 'Nenhum inventário ainda. Use Abrir inventário; a equipe conta pela tela Contagem.' : 'Nenhum inventário ainda. O administrador abre e a equipe conta pela tela Contagem.'"
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Descrição'">
        <thead><tr><th>Nº</th><th>Descrição</th><th>Situação</th><th class="right">Itens contados</th><th class="wide-only">Aberto em</th></tr></thead>
        <tbody>
          <tr v-for="i in list.data.value?.items" :key="i.id" class="clickable" @click="router.push({ name: 'inventory', params: { id: i.id } })">
            <td><RouterLink :to="{ name: 'inventory', params: { id: i.id } }" @click.stop>{{ i.id }}</RouterLink></td>
            <td>{{ i.description }}</td>
            <td><AppBadge :status="i.status">{{ INVENTORY_STATUS[i.status] }}</AppBadge></td>
            <td class="right">{{ i.items }}</td>
            <td class="wide-only">{{ dateTime(i.opened_at) }} por {{ i.opened_by_name }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="list.data.value?.page" :per-page="list.data.value?.per_page" :total="list.data.value?.total" @go="(p) => (page = p)" />
  </LoadState>

  <AppDialog :open="opening" title="Abrir inventário" :error="error" @close="opening = false">
    <form @submit.prevent="open">
      <p>A equipe conta pela tela Contagem. O estoque só muda quando você fechar o inventário.</p>
      <FormField v-slot="f" label="Descrição (opcional)" hint="Ex.: Inventário geral de dezembro">
        <UInput :id="f.id" v-model="description" autocomplete="off" :aria-describedby="f.describedby" />
      </FormField>
      <div class="dialog-footer">
        <UButton @click="opening = false">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="busy">Abrir inventário</UButton>
      </div>
    </form>
  </AppDialog>
</template>
