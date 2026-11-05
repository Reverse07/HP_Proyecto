import express from 'express';
import 'express-async-errors';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import authRoutes from './modules/auth/auth.routes.js';
import disponibilidadRoutes from './modules/disponibilidad/disponibilidad.routes.js';
import menuRoutes from './modules/menu/menu.routes.js';
import reservasRoutes from './modules/reservas/reservas.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import pedidosRoutes from './modules/pedidos/pedidos.routes.js';
import { query } from './db/pool.js';
import { errorHandler } from './middleware/errors.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Demasiadas solicitudes. Inténtalo más tarde.' } }
});

const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Demasiadas solicitudes de pago. Inténtalo más tarde.' } }
});

app.post(['/api/auth/login','/api/auth/register'], authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/disponibilidad', disponibilidadRoutes);
app.use('/api/menu', menuRoutes);
app.post('/api/reservas/:codigo/pago', paymentLimiter);
app.use('/api/reservas', reservasRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/pedidos', pedidosRoutes);

app.get('/api/health', async (_req, res) => {
  const restaurant=await query('SELECT id_restaurante FROM terra_brasa.restaurante WHERE id_restaurante=1');
  if(!restaurant.rowCount)return res.status(503).json({error:{code:'BASE_NO_CONFIGURADA',message:'La base de datos todavía no tiene el restaurante configurado. Revisa la inicialización del proyecto.'}});
  res.json({ ok: true, name: 'terra-brasa-api',base_datos:'Conectada' });
});

app.use((req: any, res: any) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } });
});

app.use(errorHandler);

export default app;
