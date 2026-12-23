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
  can('view_analytics') && ['performance', 'Desempenho'],
  can('view_cost') && ['margin', 'Margem'],
  isAdmin.value && ['stock-audit', 'Auditoria de estoque'],
  isAdmin.value && ['store', 'Empresa e lojas'],
  isAdmin.value && ['users', 'Usuários'],
].filter(Boolean));
// O fechamento é uma folha para imprimir, fora do layout: abre em outra aba.
const groups = computed(() => [
  { title: 'Balcão', links: [['sale', 'Nova venda'], ['orders', 'Vendas'], ['signed-notes', 'Notas assinadas'], ['customers', 'Clientes'], ['cash-closing', 'Fechamento de caixa', '_blank']] },
  { title: 'Estoque', links: [['count', 'Contagem'], ['products', 'Produtos'], can('manage_products') && ['brands', 'Marcas'], ['stock', 'Entrada e saída'], ['inventories', 'Inventários']].filter(Boolean) },
  ...(administration.value.length ? [{ title: 'Administração', links: administration.value }] : []),
]);

// Barra de abas do celular (HIG: no máximo 5). As quatro telas do dia a dia, e "Mais" abre o menu inteiro.
const tabs = [
  { name: 'sale', text: 'Venda', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8v8M8 12h8' },
  { name: 'orders', text: 'Vendas', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
  { name: 'products', text: 'Produtos', icon: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9' },
  { name: 'count', text: 'Contagem', icon: 'M10 6h10M10 12h10M10 18h10M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17' },
];
// Menu e abas acendem pela primeira parte do caminho (os nomes das rotas são essa parte):
// /sale/37 ainda é Venda. Fora das quatro abas, acende "Mais".
const section = computed(() => route.path.split('/')[1]);
const onOtherTab = computed(() => !tabs.some((t) => t.name === section.value));

watch(() => route.fullPath, () => (menuOpen.value = false));

function closeMenu() {
  menuOpen.value = false;
  moreButton.value?.focus();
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
        <span class="who">{{ user?.name }} <span class="role">· Loja {{ user?.branch_name }}</span></span>
        <button type="button" class="link toolbar-button top-sign-out" @click="signOut">Sair</button>
      </div>
    </header>

    <nav id="navigation" class="nav" :class="{ open: menuOpen }" aria-label="Principal">
      <div v-for="group in groups" :key="group.title" class="group">
        <p class="group-title">{{ group.title }}</p>
        <div class="group-links">
          <RouterLink v-for="[name, text, target] in group.links" :key="name" :to="{ name }" :target="target" class="item" :class="{ current: section === name }">
            {{ text }}
          </RouterLink>
        </div>
      </div>
      <!-- No celular o Sair sai da barra do topo (fica só a loja e o Online) e vem para cá. -->
      <button type="button" class="item sign-out" @click="signOut">Sair</button>
    </nav>

    <main id="content" class="content" tabindex="-1">
      <p v-if="greeting" class="greeting" role="status">{{ greeting }}</p>
      <RouterView />
    </main>

    <nav class="tabbar" aria-label="Atalhos">
      <RouterLink v-for="t in tabs" :key="t.name" :to="{ name: t.name }" class="tab" :class="{ current: !menuOpen && section === t.name }">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="t.icon" /></svg>
        <span>{{ t.text }}</span>
      </RouterLink>
      <button
        ref="moreButton"
        type="button"
        class="tab"
        :class="{ current: menuOpen || onOtherTab }"
        :aria-expanded="menuOpen"
        aria-controls="navigation"
        @click="menuOpen = !menuOpen"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" class="dots" /></svg>
        <span>{{ menuOpen ? 'Fechar' : 'Mais' }}</span>
      </button>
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

/* Barra do topo translúcida (material da HIG): o conteúdo passa por baixo, desfocado. */
.toolbar {
  grid-column: 1 / -1;
  background: var(--bar-bg);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  backdrop-filter: saturate(180%) blur(20px);
  border-bottom: 0.5px solid var(--bar-border);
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
  font-weight: 650;
  font-size: 1.2rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* O sistema identificado sem disputar com a loja: menor que ela, separado por um fio. */
.brand-system {
  box-sizing: content-box;
  padding-right: var(--space-2);
  border-right: 1px solid var(--border-light);
}
.account {
  margin-left: auto;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.who {
  font-size: 0.88rem;
  color: var(--text);
}
.role {
  color: var(--text-muted);
}
.toolbar-button {
  min-height: var(--target);
}

.nav {
  display: none;
  background: var(--bg);
  padding: var(--space-2) var(--space-3) var(--space-3);
}
/* Cabeçalho de grupo: nota pequena e cinza acima do grupo, como nos Ajustes. */
.group-title {
  font-size: 0.765rem;
  font-weight: 600;
  color: var(--text-muted);
  margin: var(--space-3) var(--space-2) var(--space-1);
}
.item {
  display: flex;
  align-items: center;
  min-height: var(--target);
  padding: 0 var(--space-3);
  color: var(--text);
  text-decoration: none;
}
.item:hover {
  background: var(--hover);
}
/* Página atual (inclusive a venda aberta ou o inventário aberto): preenchida em chumbo e em negrito. */
.item.current {
  font-weight: 600;
  background: var(--menu-current-bg);
  color: var(--menu-current-text);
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
  /* Grupos brancos de cantos redondos, cada destino separado por um fio. */
  .nav .group-links {
    background: var(--surface);
    border-radius: var(--radius);
    overflow: hidden;
  }
  .nav .item + .item {
    border-top: 0.5px solid var(--border-light);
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
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    backdrop-filter: saturate(180%) blur(20px);
    border-top: 0.5px solid var(--bar-border);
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
    font-size: 0.65rem;
    font-weight: 500;
    text-decoration: none;
  }
  .tab:hover,
  .tab:active {
    background: none;
    filter: none;
    color: var(--text);
  }
  .tab svg {
    width: 1.5rem;
    height: 1.5rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .tab .dots {
    stroke-width: 3.2;
  }
  /* Aba atual: preta e em negrito, com o ícone mais grosso. O chumbo seria igual ao cinza das outras abas. */
  .tab.current {
    color: var(--text);
    font-weight: 700;
  }
  .tab.current svg {
    stroke-width: 2.4;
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
    border: none;
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    font-weight: 400;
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
    grid-template-columns: 14rem minmax(0, 1fr);
  }
  .tabbar {
    display: none;
  }
  .nav {
    display: block;
    border-right: 0.5px solid var(--bar-border);
    position: sticky;
    top: var(--toolbar-height);
    height: calc(100dvh - var(--toolbar-height));
    overflow-y: auto;
    padding: var(--space-1) var(--space-2) var(--space-3);
  }
  .item {
    border-radius: 8px;
    padding: 0 var(--space-2);
  }
  .content {
    padding: var(--space-4) var(--space-5);
    max-width: 90rem;
  }
}
</style>
