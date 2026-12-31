// Nomes em português do que a auditoria grava (tabelas e campos do banco) e o formato de cada valor.
import { INVENTORY_STATUS, MOVEMENT_TYPES, ORDER_STATUS, document as doc, money, phone, postalCode, quantity } from './format.js';

export const ACTIONS = { insert: 'Criou', update: 'Alterou', delete: 'Apagou' };

// Cadastros. `route`: a ficha que abre pelo nome.
export const ENTITIES = {
  product: { name: 'Produtos', route: 'product' },
  order: { name: 'Vendas', route: 'order' },
  customer: { name: 'Clientes', route: 'customer' },
  inventory: { name: 'Inventários', route: 'inventory' },
  category: { name: 'Categorias' },
  user: { name: 'Usuários' },
  store: { name: 'Empresa' },
  branch: { name: 'Lojas' },
  payment_method: { name: 'Formas de pagamento' },
  price_term: { name: 'Condições de preço' },
  goal: { name: 'Metas de venda' },
  plan: { name: 'Plano de ação' },
};

// Que parte do cadastro mudou, por tabela.
export const PARTS = {
  products: 'produto', product_prices: 'preço por condição', product_images: 'foto', stock_movements: 'movimentação de estoque',
  categories: 'categoria', customers: 'cliente', customer_addresses: 'endereço',
  orders: 'venda', order_items: 'item da venda', order_payments: 'pagamento', signed_note_payments: 'recebimento de nota assinada',
  inventories: 'inventário', inventory_items: 'contagem', users: 'usuário', store: 'dados da empresa', branches: 'loja',
  payment_methods: 'forma de pagamento', branch_payment_methods: 'forma de pagamento na loja',
  price_terms: 'condição de preço', branch_price_terms: 'condição de preço na loja',
  seller_goals: 'meta do vendedor', action_plans: 'plano de ação',
};

export const FIELDS = {
  name: 'Nome', sku: 'SKU', ean: 'Código de barras', legacy_code: 'Código no sistema antigo', description: 'Descrição', brand: 'Marca',
  category_id: 'Categoria', unit: 'Unidade', ncm: 'NCM', price: 'Preço', cost: 'Custo', weight_kg: 'Peso (kg)', height_cm: 'Altura (cm)',
  width_cm: 'Largura (cm)', length_cm: 'Comprimento (cm)', counter_reserve: 'Reserva do balcão', min_stock: 'Estoque mínimo',
  sell_online: 'Vende online', active: 'Ativo', price_term: 'Condição de preço', product_id: 'Produto',
  file: 'Arquivo da foto', position: 'Ordem', width: 'Largura (px)', height: 'Altura (px)', created_by: 'Enviada por',
  type: 'Tipo', quantity: 'Quantidade', reason: 'Motivo', forced: 'Sem estoque', forced_reason: 'Motivo de vender sem estoque',
  order_id: 'Venda', inventory_id: 'Inventário', import_id: 'Importação', user_id: 'Usuário',
  document: 'CPF ou CNPJ', trade_name: 'Nome fantasia', state_registration: 'Inscrição estadual', email: 'E-mail', phone: 'Telefone',
  mobile: 'Celular', whatsapp: 'WhatsApp', notes: 'Observações', marketing_opt_in: 'Aceita divulgação', marketing_opt_in_at: 'Aceitou divulgação em',
  anonymized_at: 'Anonimizado em', is_primary: 'Endereço principal', postal_code: 'CEP', street: 'Rua', number: 'Número', complement: 'Complemento',
  district: 'Bairro', city: 'Cidade', state: 'UF', ibge_code: 'Código IBGE', reference: 'Referência', address: 'Endereço',
  channel: 'Canal', status: 'Situação', customer_id: 'Cliente', branch_id: 'Loja', subtotal: 'Subtotal', discount: 'Desconto',
  delivery_fee: 'Taxa de entrega', total: 'Total', completed_at: 'Finalizada em', canceled_at: 'Cancelado em', canceled_by: 'Cancelado por',
  cancel_reason: 'Motivo do cancelamento', deleted_at: 'Excluída em', deleted_by: 'Excluída por', delete_reason: 'Motivo da exclusão',
  customer_changed_at: 'Cliente trocado em', customer_changed_by: 'Cliente trocado por',
  unit_price: 'Preço cobrado', list_price: 'Preço de tabela', unit_cost: 'Custo na venda', allocated_discount: 'Parte do desconto da venda',
  method: 'Forma de pagamento', amount: 'Valor', fee_percent: 'Taxa (%)', amount_received: 'Recebido em dinheiro', change: 'Troco',
  order_payment_id: 'Pagamento da venda', received_at: 'Recebido em',
  opened_by: 'Aberto por', opened_at: 'Aberto em', closed_by: 'Fechado por', closed_at: 'Fechado em', section: 'Seção', counted_at: 'Contado em',
  login: 'Usuário para entrar', password_hash: 'Senha', role: 'Papel', permissions: 'Permissões',
  legal_name: 'Razão social', cnpj: 'CNPJ', receipt_footer: 'Rodapé da notinha', receipt_format: 'Formato da notinha', logo: 'Logo',
  auto_print: 'Imprime sozinha', requires_customer: 'Exige cliente', admin_only: 'Só com permissão', code: 'Código', term: 'Condição de preço',
  seller: 'Vendedor', month: 'Mês', body: 'Texto',
};
export const fieldName = (field) => FIELDS[field] ?? field;

const MONEY = new Set(['price', 'cost', 'subtotal', 'discount', 'delivery_fee', 'total', 'unit_price', 'list_price', 'unit_cost', 'allocated_discount', 'amount', 'amount_received', 'change']);
const FORMATS = {
  phone, mobile: phone, whatsapp: phone, postal_code: postalCode, document: doc, cnpj: doc,
  type: (v) => MOVEMENT_TYPES[v] ?? v,
  role: (v) => ({ admin: 'Administrador', operator: 'Operador' })[v] ?? v,
  channel: (v) => (v === 'counter' ? 'Balcão' : v),
  month: (v) => v.slice(0, 7).split('-').reverse().join('/'),
};
const seconds = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo' });
export const exactTime = (v) => seconds.format(new Date(v)).replace(', ', ',\u00a0');

/** Valor de um campo como se lê na tela. */
export function fieldValue(field, value, table) {
  if (value === null || value === undefined || value === '') return 'vazio';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'nenhuma';
  if (field === 'status') return (table === 'inventories' ? INVENTORY_STATUS : ORDER_STATUS)[value] ?? 'Excluída';
  if (field.endsWith('_at')) return exactTime(value);
  if (typeof value === 'number') return MONEY.has(field) ? money(value) : quantity(value);
  return FORMATS[field]?.(value) ?? value;
}
