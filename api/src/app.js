import express from 'express';
import { authenticate } from './middlewares/authenticate.js';
import { auditRoutes } from './modules/audit/routes.js';
import { analyticsRoutes } from './modules/analytics/routes.js';
import { requirePermission, requireRole } from './middlewares/requireRole.js';
import { authRoutes } from './modules/auth/routes.js';
import { categoryRoutes } from './modules/categories/routes.js';
import { customerRoutes } from './modules/customers/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { inventoryRoutes } from './modules/inventories/routes.js';
import { orderRoutes, reportRoutes } from './modules/orders/routes.js';
import { imageFiles, productImageRoutes } from './modules/product-images/routes.js';
import { productRoutes } from './modules/products/routes.js';
import { signedNoteRoutes } from './modules/signed-notes/routes.js';
import { stockRoutes } from './modules/stock/routes.js';
import { brandRoutes, branchRoutes, paymentMethodRoutes, priceTermRoutes, storeRoutes } from './modules/store/routes.js';
import { suggestionRoutes } from './modules/suggestions/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { errorHandler, routeNotFound } from './middlewares/errorHandler.js';

export const app = express();

// A API roda atrás de dois nginx (o do servidor e o do web), ambos em rede privada: req.ip passa a ser
// o IP real do cliente (usado no limite de login e na auditoria).
app.set('trust proxy', ['loopback', 'uniquelocal']);
app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));

app.use('/api/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/brand', brandRoutes);
app.use('/api/users', authenticate, requireRole('admin'), userRoutes);
app.use('/api/categories', authenticate, categoryRoutes);
app.use('/api/images', imageFiles);
app.use('/api/products/:product_id/images', authenticate, productImageRoutes);
app.use('/api/products', authenticate, productRoutes);
app.use('/api/stock', authenticate, stockRoutes);
app.use('/api/inventories', authenticate, inventoryRoutes);
app.use('/api/customers', authenticate, customerRoutes);
app.use('/api/store', authenticate, storeRoutes);
app.use('/api/branches', authenticate, branchRoutes);
app.use('/api/payment-methods', authenticate, paymentMethodRoutes);
app.use('/api/price-terms', authenticate, priceTermRoutes);
app.use('/api/orders', authenticate, orderRoutes);
app.use('/api/signed-notes', authenticate, signedNoteRoutes);
app.use('/api/suggestions', authenticate, suggestionRoutes);
app.use('/api/reports', authenticate, requirePermission('view_cost'), reportRoutes);
app.use('/api/audit', authenticate, requireRole('admin'), auditRoutes);
app.use('/api/analytics', authenticate, requirePermission('view_analytics'), analyticsRoutes);

app.use(routeNotFound);
app.use(errorHandler);
