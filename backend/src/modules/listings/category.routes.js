// Food categories (read by everyone; managed by admins).
//
// Since 2026-12-13 restaurants and marquees have separate lists (change list item 43):
//   GET /categories?for=RESTAURANT  -> restaurant categories (and shared ones)
//   GET /categories?for=EVENT       -> event / marquee categories: qorma, biryani and pulao,
//                                      Chinese, starters, tikka, naan, mithai, raita, drinks
//   GET /categories                 -> all (NGOs may request any category)
// Categories with the same matchGroup fill each other's requests (e.g. a restaurant's
// "Rice and biryani" and a wedding's "Biryani and pulao").
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';

const router = Router();

router.get('/', validate({ query: z.object({ for: z.enum(['RESTAURANT', 'EVENT']).optional() }) }), async (req, res) => {
  const where = req.q.for ? { scope: { in: ['ALL', req.q.for] } } : {};
  res.json({ categories: await prisma.foodCategory.findMany({ where, orderBy: { name: 'asc' } }) });
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  defaultSafeHours: z.number().int().min(1).max(168),
  scope: z.enum(['ALL', 'RESTAURANT', 'EVENT']).optional(),
  matchGroup: z.string().trim().regex(/^[A-Z_]{2,30}$/, 'Use capital letters, e.g. RICE').nullable().optional(),
});

router.post('/', authenticate, requireRole('ADMIN'), validate({ body: categorySchema }), async (req, res) => {
  res.status(201).json({ category: await prisma.foodCategory.create({ data: req.body }) });
});

router.patch(
  '/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({ params: z.object({ id: z.coerce.number().int().positive() }), body: categorySchema.partial() }),
  async (req, res) => {
    res.json({ category: await prisma.foodCategory.update({ where: { id: req.params.id }, data: req.body }) });
  },
);

export default router;
