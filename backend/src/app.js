// Express application (modular monolith: one folder per module under src/modules).
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env, otpKeyFingerprint } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { sweepOnRead } from './modules/allocations/sweep.service.js';
import './modules/matching/matching.service.js'; // Member 2: registers the matching engine

import accessRoutes from './modules/access/access.routes.js';
import categoryRoutes from './modules/listings/category.routes.js';
import listingRoutes from './modules/listings/listing.routes.js';
import requestRoutes from './modules/matching/request.routes.js';
import allocationRoutes from './modules/allocations/allocation.routes.js';
import rescueRoutes from './modules/rescue/rescue.routes.js';
import reportRoutes from './modules/tracking/report.routes.js';
import notificationRoutes from './modules/notifications-admin/notification.routes.js';
import adminRoutes from './modules/notifications-admin/admin.routes.js';
import locationRoutes from './modules/location/location.routes.js';
import ngoDirectoryRoutes from './modules/location/ngo-directory.routes.js';
import reliabilityRoutes from './modules/tracking/reliability.routes.js';
import riderRoutes from './modules/riders/rider.routes.js';
import foodPreventionRoutes from './modules/food-prevention/food.routes.js'; // Member 2
import eventRoutes from './modules/events/event.routes.js'; // Member 2
import impactRoutes from './modules/impact/impact.routes.js'; // Member 2
import fairnessRoutes from './modules/fairness/fairness.routes.js'; // Member 2
import documentRoutes from './modules/documents/document.routes.js';
import publicRoutes from './modules/location/public.routes.js';

export function createApp() {
  const app = express();
  // Hosts such as Render put one proxy in front of the app. Trusting exactly one hop makes
  // req.ip the real visitor (from X-Forwarded-For), so the rate limits count each visitor
  // separately instead of blocking everyone together. Locally there is no proxy: no effect.
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL.split(',').map((s) => s.trim()), credentials: true }));
  // Document uploads carry a picture as base64 (up to 3 MB, about 4 MB as text); every
  // other route keeps the small limit
  const smallJson = express.json({ limit: '100kb' });
  const uploadJson = express.json({ limit: '5mb' });
  app.use((req, res, next) => (req.path.startsWith('/api/documents') ? uploadJson : smallJson)(req, res, next));
  if (env.NODE_ENV === 'development') app.use(morgan('dev'));

  app.get('/api/health', async (_req, res) => {
    let database = 'up';
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    // codeKey: a short fingerprint of the pickup / delivery code key (never the key). Every
    // laptop on the shared database must show the same codeKey, or codes fail across laptops.
    res.status(database === 'up' ? 200 : 503).json({ status: 'ok', database, time: new Date().toISOString(), codeKey: otpKeyFingerprint });
  });

  app.use('/api', apiLimiter);
  app.use('/api', sweepOnRead); // expire-on-read: cheap check before GET requests

  app.use('/api/auth', accessRoutes);
  app.use('/api/categories', categoryRoutes);
  app.use('/api/areas', locationRoutes);
  app.use('/api/ngos', ngoDirectoryRoutes); // public NGO directory for households
  app.use('/api/listings', listingRoutes);
  app.use('/api/requests', requestRoutes);
  app.use('/api/allocations', allocationRoutes);
  app.use('/api/tasks', rescueRoutes);
  app.use('/api/riders', riderRoutes); // Food Riders: applications, duty, records, ratings
  app.use('/api/reports', reportRoutes);
  app.use('/api/reliability', reliabilityRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/documents', documentRoutes); // certificates, CNIC / face pictures, licences, vehicle papers
  app.use('/api/public', publicRoutes); // registered restaurants (home page and NGO portal), fare table, reasons

  // ---- Member 2 modules
  app.use('/api/food', foodPreventionRoutes); // M2 forecast and prevention
  app.use('/api/events', eventRoutes); // M3 events
  app.use('/api/impact', impactRoutes); // M9 impact
  app.use('/api/fairness', fairnessRoutes); // M10 fairness

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
