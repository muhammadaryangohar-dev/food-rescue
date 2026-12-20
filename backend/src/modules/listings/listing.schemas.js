import { z } from 'zod';
import { latitude, longitude, pointTogether } from '../../lib/validators.js';

const datetime = z.coerce.date({ invalid_type_error: 'Enter a valid date and time' });
const id = z.coerce.number().int().positive();

export const idParams = z.object({ id });

const listingFields = z.object({
  categoryId: z.number().int().positive(),
  description: z.string().trim().min(3, 'Describe the food').max(500).refine((t) => (t.match(/\p{L}/gu) ?? []).length >= 2, 'Describe the food in words'),
  confirmedQuantity: z.number().int().min(1, 'Quantity must be at least 1 serving').max(100000),
  preparedAt: datetime,
  safeUntil: datetime,
  collectionDeadline: datetime,
  address: z.string().trim().min(3).max(300).optional(),
  area: z.string().trim().min(2).max(100).optional(),
  latitude: latitude.optional().nullable(),
  longitude: longitude.optional().nullable(),
  handlingNotes: z.string().trim().max(500).optional(),
  dietaryInfo: z.string().trim().max(200).optional(),
  safetyConfirmed: z.literal(true, { errorMap: () => ({ message: 'You must confirm the food is safe to eat' }) }),
  eventId: z.number().int().positive().optional(),
});
export const createListingSchema = listingFields.superRefine(pointTogether);

// Fields that are locked once the listing has any allocation (edit-vs-consistency trade-off)
export const LOCKED_FIELDS = ['categoryId', 'confirmedQuantity', 'preparedAt', 'safeUntil', 'collectionDeadline', 'address', 'area', 'latitude', 'longitude'];

export const updateListingSchema = listingFields
  .omit({ safetyConfirmed: true, eventId: true })
  .partial()
  .strict()
  .superRefine(pointTogether)
  .refine((d) => Object.keys(d).length > 0, 'Nothing to update');

export const listQuerySchema = z.object({
  status: z.enum(['OPEN', 'CLOSED', 'EXPIRED']).optional(),
  categoryId: id.optional(),
  area: z.string().trim().optional(),
});

export const withdrawSchema = z.object({ reason: z.string().trim().max(300).optional() });
