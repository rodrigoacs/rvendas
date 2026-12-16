<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useSession } from '../composables/useSession.js';

const { user, isAdmin, logout } = useSession();
const router = useRouter();
const route = useRoute();
const menuOpen = ref(false);
const menuButton = ref(null);

const groups = computed(() => [
  { title: 'Balcão', links: [['sale', 'Nova venda'], ['orders', 'Vendas'], ['customers', 'Clientes']] },
  { title: 'Estoque', links: [['count', 'Contagem'], ['products', 'Produtos'], ['stock', 'Entrada e saída'], ['inventories', 'Inventários']] },
  ...(isAdmin.value
    ? [{ title: 'Administração', links: [['performance', 'Desempenho'], ['margin', 'Margem'], ['store', 'Empresa e lojas'], ['users', 'Usuários']] }]
    : []),
]);

watch(() => route.fullPath, () => (menuOpen.value = false));

function closeMenu() {
  menuOpen.value = false;
  menuButton.value?.focus();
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
      <button
        ref="menuButton"
        type="button"
        class="menu-button"
        :aria-expanded="menuOpen"
        aria-controls="navigation"
        @click="menuOpen = !menuOpen"
      >
        {{ menuOpen ? 'Fechar' : 'Menu' }}
      </button>
      <RouterLink :to="{ name: 'sale' }" class="brand">RVendas</RouterLink>
      <div class="account">
        <span class="who">{{ user?.name }} <span class="role">· Loja {{ user?.branch_name }}</span></span>
        <button type="button" class="toolbar-button" @click="signOut">Sair</button>
      </div>
    </header>

    <nav id="navigation" class="nav" :class="{ open: menuOpen }" aria-label="Principal">
      <div v-for="group in groups" :key="group.title" class="group">
        <p class="group-title">{{ group.title }}</p>
        <RouterLink v-for="[name, text] in group.links" :key="name" :to="{ name }" class="item">
          {{ text }}
        </RouterLink>
      </div>
    </nav>

    <main id="content" class="content" tabindex="-1">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.app {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: 1fr;
  grid-template-rows: auto 1fr;
}

/* A placa da loja: faixa firme no topo, na cor da marca. */
.toolbar {
  grid-column: 1 / -1;
  background: var(--plate);
  color: var(--on-plate);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0 var(--space-3);
  min-height: var(--toolbar-height);
  position: sticky;
  top: 0;
  z-index: 10;
}
.toolbar :focus-visible {
  outline-color: var(--on-plate);
}
.brand {
  color: var(--on-plate);
  font-weight: 700;
  font-size: 1.3rem;
  text-decoration: none;
  padding: var(--space-1) 0;
}
.account {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.who {
  font-size: 0.9rem;
}
.role {
  color: var(--on-plate-muted);
}
/* Botões da placa: contorno claro, para ficarem visíveis no fundo escuro. */
.menu-button,
.toolbar-button {
  background: transparent;
  border-color: var(--on-plate-muted);
  color: var(--on-plate);
  font-weight: 500;
  padding: 0 var(--space-3);
}
.menu-button:hover,
.toolbar-button:hover {
  background: rgb(255 255 255 / 0.1);
}

.nav {
  display: none;
  background: var(--bg);
  border-bottom: 1px solid var(--border-light);
  padding: var(--space-2) var(--space-2) var(--space-3);
}
.nav.open {
  display: block;
}
.group + .group {
  margin-top: var(--space-2);
}
/* Cabeçalho de grupo do menu: pequeno e secundário, para não competir com os destinos. */
.group-title {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-muted);
  margin: var(--space-3) var(--space-2) var(--space-1);
}
.item {
  display: flex;
  align-items: center;
  min-height: var(--target);
  padding: 0 var(--space-2);
  border-radius: var(--radius-control);
  color: var(--text);
  text-decoration: none;
}
.item:hover {
  background: var(--hover);
}
/* Página atual: faixa na cor de sinalização, com peso maior (forma e peso, não só cor). */
.item.router-link-active {
  font-weight: 600;
  background: var(--signal);
  color: var(--on-signal);
}

.content {
  padding: var(--space-3);
  width: 100%;
  min-width: 0;
}

@media (max-width: 600px) {
  .who {
    display: none;
  }
}

/* A partir de tablet deitado, o menu vira coluna fixa à esquerda. */
@media (min-width: 900px) {
  .app {
    grid-template-columns: 13rem 1fr;
  }
  .menu-button {
    display: none;
  }
  .nav {
    display: block;
    border-bottom: none;
    border-right: 1px solid var(--border-light);
    position: sticky;
    top: calc(var(--toolbar-height) + 1px);
    height: calc(100dvh - var(--toolbar-height) - 1px);
    overflow-y: auto;
  }
  .content {
    padding: var(--space-3) var(--space-4);
  }
}
</style>
