<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useBrand } from '../composables/useBrand.js';
import { useSession } from '../composables/useSession.js';
import ConnectionStatus from './ConnectionStatus.vue';

const { user, isAdmin, can, logout, greeting } = useSession();
// O bom-dia de quem acabou de entrar some sozinho depois de uns segundos.
watch(greeting, (text) => text && setTimeout(() => (greeting.value = ''), 6000), { immediate: true });
const router = useRouter();
const route = useRoute();
const brand = useBrand();
brand.load();
const menuOpen = ref(false);
const moreButton = ref(null);

const administration = computed(() => [
  can('view_analytics') && ['performance', 'Desempenho', 'i-lucide-chart-line'],
  can('view_cost') && ['margin', 'Margem', 'i-lucide-percent'],
  isAdmin.value && ['audit', 'Auditoria', 'i-lucide-history'],
  isAdmin.value && ['stock-audit', 'Auditoria de estoque', 'i-lucide-file-clock'],
  isAdmin.value && ['store', 'Empresa e lojas', 'i-lucide-store'],
  isAdmin.value && ['users', 'Usuários', 'i-lucide-user-cog'],
].filter(Boolean));
// O fechamento é uma folha para imprimir, fora do layout: abre em outra aba.
const groups = computed(() => [
  {
    title: 'Balcão',
    links: [
      ['sale', 'Nova venda', 'i-lucide-circle-plus'],
      ['orders', 'Vendas', 'i-lucide-receipt'],
      ['signed-notes', 'Notas assinadas', 'i-lucide-signature'],
      ['customers', 'Clientes', 'i-lucide-users'],
      ['cash-closing', 'Fechamento de caixa', 'i-lucide-calculator', '_blank'],
    ],
  },
  {
    title: 'Estoque',
    links: [
      ['count', 'Contagem', 'i-lucide-list-checks'],
      ['products', 'Produtos', 'i-lucide-package'],
      can('manage_products') && ['brands', 'Marcas', 'i-lucide-tag'],
      ['stock', 'Entrada e saída', 'i-lucide-arrow-left-right'],
      ['inventories', 'Inventários', 'i-lucide-clipboard-list'],
    ].filter(Boolean),
  },
  ...(administration.value.length ? [{ title: 'Administração', links: administration.value }] : []),
]);

// Barra de abas do celular (HIG: no máximo 5). As quatro telas do dia a dia, e "Mais" abre o menu inteiro.
const tabs = [
  { name: 'sale', text: 'Venda', icon: 'i-lucide-circle-plus' },
  { name: 'orders', text: 'Vendas', icon: 'i-lucide-receipt' },
  { name: 'products', text: 'Produtos', icon: 'i-lucide-package' },
  { name: 'count', text: 'Contagem', icon: 'i-lucide-list-checks' },
];
// Menu e abas acendem pela primeira parte do caminho (os nomes das rotas são essa parte):
// /sale/37 ainda é Venda. Fora das quatro abas, acende "Mais".
const section = computed(() => route.path.split('/')[1]);
const onOtherTab = computed(() => !tabs.some((t) => t.name === section.value));

watch(() => route.fullPath, () => (menuOpen.value = false));

function closeMenu() {
  menuOpen.value = false;
  moreButton.value?.$el.focus();
}

async function signOut() {
  await logout();
  router.push({ name: 'login' });
}
</script>

<template>
  <div class="app" @keydown.esc="menuOpen && closeMenu()">
    <!-- Teclado: sem isto, cada tela começa passando por todos os itens do menu. -->
    <a href="#content" class="skip-link">Pular para o conteúdo</a>
    <header class="toolbar">
      <!-- RVendas primeiro, a loja (logo e nome de Empresa e lojas) logo depois: pedido do dono em 19/12/2026. -->
      <RouterLink :to="{ name: 'sale' }" class="brand">
        <template v-if="brand.name.value">
          <img src="/rvendas-horizontal.svg" alt="RVendas" width="116" height="28" class="brand-system" />
          <img v-if="brand.logo.value" :src="brand.logo.value" alt="" height="48" class="brand-logo" />
          <span class="brand-name">{{ brand.name.value }}</span>
        </template>
        <img v-else src="/rvendas-horizontal.svg" alt="RVendas" width="149" height="36" />
      </RouterLink>
      <div class="account">
        <ConnectionStatus />
        <span class="who">
          <span class="initial" aria-hidden="true">{{ user?.name?.[0] }}</span>
          <span>{{ user?.name }}<span class="role">Loja {{ user?.branch_name }}</span></span>
        </span>
        <UButton icon="i-lucide-log-out" variant="ghost" class="top-sign-out" @click="signOut">Sair</UButton>
      </div>
    </header>

    <nav id="navigation" class="nav" :class="{ open: menuOpen }" aria-label="Principal">
      <div v-for="group in groups" :key="group.title" class="group">
        <p class="group-title">{{ group.title }}</p>
        <div class="group-links">
          <RouterLink v-for="[name, text, icon, target] in group.links" :key="name" :to="{ name }" :target="target" class="item" :class="{ current: section === name }">
            <UIcon :name="icon" class="item-icon" />{{ text }}
          </RouterLink>
        </div>
      </div>
      <!-- No celular o Sair sai da barra do topo (fica só a loja e o Online) e vem para cá. -->
      <UButton icon="i-lucide-log-out" class="sign-out" @click="signOut">Sair</UButton>
    </nav>

    <main id="content" class="content" tabindex="-1">
      <p v-if="greeting" class="greeting" role="status">{{ greeting }}</p>
      <RouterView />
    </main>

    <nav class="tabbar" aria-label="Atalhos">
      <RouterLink v-for="t in tabs" :key="t.name" :to="{ name: t.name }" class="tab" :class="{ current: !menuOpen && section === t.name }">
        <UIcon :name="t.icon" />
        <span>{{ t.text }}</span>
      </RouterLink>
      <UButton
        ref="moreButton"
        class="tab"
        :class="{ current: menuOpen || onOtherTab }"
        :aria-expanded="menuOpen"
        aria-controls="navigation"
        @click="menuOpen = !menuOpen"
      >
        <UIcon :name="menuOpen ? 'i-lucide-x' : 'i-lucide-menu'" />
        <span>{{ menuOpen ? 'Fechar' : 'Mais' }}</span>
      </UButton>
    </nav>
  </div>
</template>

<style scoped>
.app {
  min-height: 100dvh;
  display: grid;
  /* minmax(0, ...): um nome de loja comprido encolhe com reticências em vez de alargar a página. */
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto 1fr;
}

/* Barra do topo translúcida: o conteúdo passa por baixo, desfocado. */
.toolbar {
  grid-column: 1 / -1;
  background: var(--bar-bg);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--bar-border);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0 var(--space-3);
  min-height: var(--toolbar-height);
  position: sticky;
  top: 0;
  z-index: 10;
}
.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--target);
  color: var(--text);
  text-decoration: none;
}
.brand-logo {
  width: auto;
  max-width: 12rem;
  object-fit: contain;
}
.brand-name {
  color: var(--text-soft);
  font-weight: 600;
  font-size: 1.15rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* O sistema identificado sem disputar com a loja: menor que ela. */
.brand-system {
  box-sizing: content-box;
  padding-right: var(--space-1);
}
.account {
  margin-left: auto;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.who {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 0.75rem;
  line-height: 1.35;
  color: var(--text-soft);
}
.initial {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  background: var(--hover);
  font-size: 0.875rem;
}
.role {
  display: block;
  color: var(--text-muted);
}

.nav {
  display: none;
  background: var(--surface);
  padding: var(--space-2) var(--space-3) var(--space-3);
}
/* Grupos separados por um fio, com o nome em cima. */
.group + .group {
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-light);
}
.group-title {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--text);
  margin: 0;
  padding: 0.4rem 0.625rem;
}
.item {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--target);
  padding: 0 0.625rem;
  border-radius: var(--radius-control);
  color: var(--text-muted);
  font-size: 0.875rem;
  font-weight: 500;
  text-decoration: none;
}
.item:hover {
  background: var(--bg);
  color: var(--text);
}
.item-icon {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
}
/* Página atual (inclusive a venda aberta ou o inventário aberto): fundo cinza e texto escuro. */
.item.current {
  background: var(--hover);
  color: var(--text);
}

.greeting {
  margin: 0 0 var(--space-3);
  color: var(--text-muted);
  font-weight: 600;
}
.content {
  padding: var(--space-3);
  width: 100%;
  min-width: 0;
}

/* Celular: barra de abas embaixo e o menu inteiro numa folha que cobre a tela. */
@media (max-width: 899px) {
  .content {
    padding-bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom) + var(--space-4));
  }
  .nav.open {
    display: block;
    position: fixed;
    inset: var(--toolbar-height) 0 calc(var(--tabbar-height) + env(safe-area-inset-bottom)) 0;
    z-index: 9;
    overflow-y: auto;
  }
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 10;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--bar-bg);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    border-top: 1px solid var(--bar-border);
  }
  .tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    min-height: var(--tabbar-height);
    padding: var(--space-1) 0;
    border: none;
    border-radius: 0;
    background: none;
    color: var(--text-muted);
    font-size: 0.75rem;
    font-weight: 400;
    text-decoration: none;
  }
  .tab:hover,
  .tab:active {
    background: none;
    filter: none;
    color: var(--text);
  }
  .tab :deep(svg),
  .tab .iconify {
    width: 1.25rem;
    height: 1.25rem;
  }
  .tab.current {
    color: var(--text);
    font-weight: 600;
  }
}

@media (max-width: 600px) {
  .who,
  .top-sign-out {
    display: none;
  }
}
.sign-out {
  display: none;
}
@media (max-width: 600px) {
  .nav .sign-out {
    display: flex;
    width: 100%;
    margin-top: var(--space-4);
  }
}
/* Celular estreito: a loja fica com o espaço; "RVendas" volta a partir de 480px. */
@media (max-width: 479px) {
  .brand-system {
    display: none;
  }
}

/* A partir de tablet deitado, o menu vira barra lateral fixa e a barra de abas some. */
@media (min-width: 900px) {
  .app {
    grid-template-columns: 15rem minmax(0, 1fr);
  }
  .tabbar {
    display: none;
  }
  .nav {
    display: block;
    border-right: 1px solid var(--bar-border);
    position: sticky;
    top: var(--toolbar-height);
    height: calc(100dvh - var(--toolbar-height));
    overflow-y: auto;
    padding: 0.75rem;
  }
  .item {
    min-height: 32px; /* menu inteiro cabe na tela do balcão sem rolar */
  }
  .content {
    padding: var(--space-4) 2rem var(--space-5);
    max-width: 90rem;
  }
}
</style>
