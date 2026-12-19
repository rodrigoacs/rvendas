import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/client.js';
import { parseCodeEntry } from './productEntry.js';

// Começar uma venda pelo produto (Nova venda e fim da venda). Código exato entra direto com a
// quantidade (D2); escolha pela busca abre a venda com o produto para conferir. Venda vazia não é
// criada: sem produto achado, só o aviso.
export function useStartSale() {
  const router = useRouter();
  const busy = ref(false);
  const error = ref('');

  async function openSale(product, quantity, { direct }) {
    const order = await api.post('/orders', {});
    if (direct) {
      try {
        await api.post(`/orders/${order.id}/items`, { product_id: product.id, quantity, price_term: 'cash' });
        return router.push({ name: 'sale-order', params: { id: order.id } });
      } catch {
        // Sem preço à vista, sem estoque...: a venda abre com o produto escolhido e o motivo na tela.
      }
    }
    router.push({ name: 'sale-order', params: { id: order.id }, query: { product: product.id, quantity } });
  }

  async function guarded(fn) {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
      await fn();
    } catch (e) {
      error.value = e.message;
    } finally {
      busy.value = false;
    }
  }

  const startByCode = (text) => {
    const { quantity, code } = parseCodeEntry(text);
    return guarded(async () => {
      let product;
      try {
        product = await api.get(`/products/code/${encodeURIComponent(code)}`);
      } catch (e) {
        if (e.status !== 404) throw e;
        error.value = `Nenhum produto com o código ${code}. Confira o código ou digite parte do nome.`;
        return;
      }
      await openSale(product, quantity, { direct: true });
    });
  };
  const startWithProduct = (product) => guarded(() => openSale(product, 1, { direct: false }));

  return { busy, error, startByCode, startWithProduct };
}
