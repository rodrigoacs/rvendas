import { createRouter, createWebHistory } from 'vue-router';
import AppLayout from './components/AppLayout.vue';
import { useSession } from './composables/useSession.js';

const page = (name) => () => import(`./pages/${name}.vue`);
const admin = { admin: true };

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: page('Login'), meta: { public: true } },
    // A notinha fica fora do layout: a página é só o papel que vai para a impressora.
    { path: '/orders/:id/receipt', name: 'receipt', component: page('Receipt') },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: { name: 'sale' } },
        { path: 'sale', name: 'sale', component: page('SaleStart') },
        { path: 'sale/:id', name: 'sale-order', component: page('Sale') },
        { path: 'orders', name: 'orders', component: page('Orders') },
        { path: 'orders/:id', name: 'order', component: page('Order') },
        { path: 'customers', name: 'customers', component: page('Customers') },
        { path: 'customers/new', name: 'customer-new', component: page('CustomerForm') },
        { path: 'customers/:id', name: 'customer', component: page('Customer') },
        { path: 'customers/:id/edit', name: 'customer-edit', component: page('CustomerForm') },
        { path: 'count', name: 'count', component: page('Count') },
        { path: 'products', name: 'products', component: page('Products') },
        { path: 'products/new', name: 'product-new', component: page('ProductForm'), meta: admin },
        { path: 'products/:id', name: 'product', component: page('Product') },
        { path: 'products/:id/edit', name: 'product-edit', component: page('ProductForm'), meta: admin },
        { path: 'stock', name: 'stock', component: page('Stock') },
        { path: 'inventories', name: 'inventories', component: page('Inventories') },
        { path: 'inventories/:id', name: 'inventory', component: page('Inventory') },
        { path: 'margin', name: 'margin', component: page('Margin'), meta: admin },
        { path: 'store', name: 'store', component: page('Store'), meta: admin },
        { path: 'users', name: 'users', component: page('Users'), meta: admin },
        { path: ':path(.*)*', name: 'not-found', component: page('NotFound') },
      ],
    },
  ],
});

router.beforeEach(async (to) => {
  if (to.meta.public) return true;
  const { load, isAdmin } = useSession();
  if (!(await load())) return { name: 'login', query: { back: to.fullPath } };
  if (to.matched.some((r) => r.meta.admin) && !isAdmin.value) return { name: 'sale' };
  return true;
});

const titles = { login: 'Entrar', sale: 'Nova venda', count: 'Contagem', receipt: 'Notinha' };
router.afterEach((to) => {
  document.title = titles[to.name] ? `${titles[to.name]} | RVendas` : 'RVendas';
});
