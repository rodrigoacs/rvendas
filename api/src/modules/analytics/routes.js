import { Router } from 'express';
import { sendCsv } from '../../lib/csv.js';
import * as service from './service.js';

export const analyticsRoutes = Router();
analyticsRoutes.get('/', async (req, res) => res.json(await service.dashboard(req.query)));
analyticsRoutes.get('/sales', async (req, res) => res.json(await service.salesList(req.query)));
analyticsRoutes.get('/abc', async (req, res) => res.json(await service.abc(req.query)));
analyticsRoutes.get('/stock', async (req, res) => res.json(await service.stock(req.query)));
analyticsRoutes.get('/count', async (_req, res) => res.json(await service.lastCount()));

// Os números do pg chegam como texto: Number() para o CSV sair com vírgula decimal.
const n = (v) => (v === null || v === undefined ? null : Number(v));

analyticsRoutes.get('/abc.csv', async (req, res) => {
  const { filters, rows } = await service.abcExport(req.query);
  sendCsv(res, `curva-abc-${filters.from}-a-${filters.to}.csv`, [
    ['Posição', (r) => r.rank], ['Classe', (r) => r.class], ['Produto', (r) => r.name], ['Marca', (r) => r.brand],
    ['Unidade', (r) => r.unit], ['Quantidade', (r) => n(r.quantity)], ['Faturamento (R$)', (r) => n(r.revenue)],
    ['Participação (%)', (r) => n((r.share * 100).toFixed(2))], ['Acumulado (%)', (r) => n((r.cumulative * 100).toFixed(2))],
  ], rows);
});

const STOCK_FILES = { below_min: 'abaixo-do-minimo', idle: 'parados', coverage: 'cobertura-baixa' };
analyticsRoutes.get('/stock.csv', async (req, res) => {
  const { list, rows } = await service.stockExport(req.query);
  sendCsv(res, `estoque-${STOCK_FILES[list]}.csv`, [
    ['Produto', (r) => r.name], ['Marca', (r) => r.brand], ['Unidade', (r) => r.unit], ['Estoque', (r) => n(r.stock)],
    ['Mínimo', (r) => n(r.min_stock)], ['Vendido em 30 dias', (r) => n(r.sold_30)], ['Cobertura (dias)', (r) => n(r.coverage_days)],
    ['Última venda', (r) => r.last_sale], ['Custo (R$)', (r) => n(r.cost)], ['Estoque a custo (R$)', (r) => n(r.stock_value)],
  ], rows);
});
