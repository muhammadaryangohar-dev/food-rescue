// Documents, mounted at /api/documents. Uploads are JSON with the file as base64
// (app.js gives this path a 5 MB body limit; every other path keeps 100 kB).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './document.service.js';

const router = Router();
router.use(authenticate);

const idParams = z.object({ id: z.coerce.number().int().positive() });

router.post(
  '/',
  validate({
    body: z
      .object({
        kind: z.enum(['FOOD_CERTIFICATE', 'OWNER_CNIC', 'RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE', 'VEHICLE_DOCUMENT']),
        fileName: z.string().trim().max(120).optional(),
        mimeType: z.string().trim().max(60).optional(),
        dataBase64: z.string().min(10, 'Attach the file'),
        vehicleId: z.number().int().positive().optional(),
      })
      .strict(),
  }),
  async (req, res) => {
    res.status(201).json({ document: await service.upload(req.user, req.body) });
  },
);

router.get('/mine', async (req, res) => {
  res.json({ documents: await service.myDocuments(req.user) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ document: await service.getMeta(req.user, req.params.id) });
});

// The file itself (for an <img> or a download link)
router.get('/:id/file', validate({ params: idParams }), async (req, res) => {
  const doc = await service.getFile(req.user, req.params.id);
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${doc.fileName.replace(/[^\w.-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(Buffer.from(doc.data));
});

export default router;
