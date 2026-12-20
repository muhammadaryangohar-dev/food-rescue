// Uploaded documents (change list items 2, 13, 15, 33, 40): a donor business's food
// authority certificate and owner CNIC; a rider's CNIC picture, face photo, driving
// licence and vehicle papers. Files are kept in the database (max 3 MB each), so every
// teammate's server sees the same files.
//
// Who may see a file:
//   - its owner (the business's staff, or the rider), and admins
//   - a rider's files: also the NGOs the rider has applied to or works for, so they can
//     check the rider before approving (and the face photo against the real person)
import { prisma } from '../../lib/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { notifyUsers, adminUserIds } from '../../lib/notify.js';
import { readText, parseCertificate } from '../../lib/ocr.js';

export const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const ORG_KINDS = ['FOOD_CERTIFICATE', 'OWNER_CNIC'];
const RIDER_KINDS = ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE', 'VEHICLE_DOCUMENT'];

const META = { id: true, kind: true, organisationId: true, volunteerId: true, vehicleId: true, fileName: true, mimeType: true, sizeBytes: true, ocrStatus: true, ocrFields: true, createdAt: true };

/** "data:image/png;base64,AAAA" or plain base64 -> { buffer, mimeType } */
function decode({ dataBase64, mimeType }) {
  let data = String(dataBase64 || '');
  let type = mimeType;
  const m = data.match(/^data:([^;]+);base64,(.*)$/s);
  if (m) {
    type = type || m[1];
    data = m[2];
  }
  if (!ALLOWED_TYPES.includes(type)) throw badRequest('Upload a JPG, PNG, WebP picture or a PDF');
  const buffer = Buffer.from(data, 'base64');
  if (buffer.length === 0) throw badRequest('The file is empty');
  if (buffer.length > MAX_BYTES) throw badRequest('The file is larger than 3 MB. Upload a smaller picture.');
  // The file must really be what it says (its first bytes), not just labelled so
  if (!looksLike(buffer, type)) throw badRequest('This file is not a real JPG, PNG, WebP picture or PDF. Upload the original photo or scan.');
  return { buffer, mimeType: type };
}

/** File signatures ("magic bytes") of the allowed types. */
function looksLike(b, type) {
  if (type === 'image/png') return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'image/jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === 'image/webp') return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'application/pdf') return b.length > 5 && b.toString('ascii', 0, 5) === '%PDF-';
  return false;
}

// Enough for re-uploads of a blurry picture, without letting one account fill the database
const MAX_PER_KIND = 10;

/** Upload a document for the current user's organisation or rider profile. */
export async function upload(user, { kind, fileName, mimeType, dataBase64, vehicleId }) {
  const { buffer, mimeType: type } = decode({ dataBase64, mimeType });
  const owner = {};
  if (ORG_KINDS.includes(kind)) {
    if (user.role !== 'DONOR' || !user.organisationId) throw forbidden('Only restaurants and marquees / caterers upload this document');
    owner.organisationId = user.organisationId;
  } else if (RIDER_KINDS.includes(kind)) {
    if (user.role !== 'VOLUNTEER' || !user.volunteerProfile) throw forbidden('Only Food Riders upload this document');
    owner.volunteerId = user.volunteerProfile.id;
    if (kind === 'VEHICLE_DOCUMENT') {
      if (!vehicleId) throw badRequest('Say which vehicle these papers are for (vehicleId)');
      const v = await prisma.riderVehicle.findUnique({ where: { id: vehicleId } });
      if (!v || v.volunteerId !== user.volunteerProfile.id) throw notFound('Vehicle');
      owner.vehicleId = vehicleId;
    }
  } else {
    throw badRequest('Unknown document type');
  }
  if ((await prisma.document.count({ where: { kind, ...owner } })) >= MAX_PER_KIND) {
    throw conflict(`You have uploaded ${MAX_PER_KIND} of these already. Contact an administrator if you need to replace one.`);
  }

  const doc = await prisma.document.create({
    data: {
      kind,
      ...owner,
      fileName: String(fileName || `${kind.toLowerCase()}`).slice(0, 120),
      mimeType: type,
      sizeBytes: buffer.length,
      data: buffer,
      ocrStatus: kind === 'FOOD_CERTIFICATE' ? 'PENDING' : null,
      uploadedById: user.id,
    },
    select: META,
  });

  if (kind === 'FOOD_CERTIFICATE') {
    // Scan in the background: the upload answers at once, the admin sees the result later
    setImmediate(() => scanCertificate(doc.id).catch((err) => console.error('[ocr] scan failed:', err.message)));
    await notifyUsers(prisma, await adminUserIds(prisma), {
      type: 'VERIFICATION_NEEDED',
      message: `${user.organisation?.name ?? 'A business'} uploaded its food authority certificate. Check it before approving.`,
      link: '/admin/verifications',
    });
  }
  return doc;
}

/**
 * Read the certificate and copy what was found into the organisation's EMPTY licence
 * fields (never overwriting what the business or the admin entered). The admin checks
 * everything before approving.
 */
export async function scanCertificate(documentId) {
  const doc = await prisma.document.findUnique({ where: { id: documentId } });
  if (!doc || doc.kind !== 'FOOD_CERTIFICATE') return null;
  let result;
  try {
    result = await readText(doc.data, doc.mimeType);
  } catch (err) {
    await prisma.document.update({ where: { id: doc.id }, data: { ocrStatus: 'FAILED', ocrFields: { error: err.message } } });
    return null;
  }
  if (result.skipped) {
    await prisma.document.update({ where: { id: doc.id }, data: { ocrStatus: 'SKIPPED', ocrFields: { note: result.skipped } } });
    return null;
  }
  const fields = parseCertificate(result.text);
  await prisma.document.update({ where: { id: doc.id }, data: { ocrStatus: 'DONE', ocrText: result.text.slice(0, 5000), ocrFields: fields } });

  const org = await prisma.organisation.findUnique({ where: { id: doc.organisationId } });
  const fill = {};
  if (!org.licenceNumber && fields.licenceNumber) {
    const authority = fields.licenceAuthority ?? org.licenceAuthority;
    const taken = await prisma.organisation.findFirst({ where: { licenceAuthority: authority, licenceNumber: fields.licenceNumber, id: { not: org.id } }, select: { id: true } });
    if (!taken) fill.licenceNumber = fields.licenceNumber;
  }
  if (!org.licenceExpiresOn && fields.licenceExpiresOn) fill.licenceExpiresOn = new Date(`${fields.licenceExpiresOn}T00:00:00.000Z`);
  if (!org.licenceAuthority && fields.licenceAuthority) fill.licenceAuthority = fields.licenceAuthority;
  if (Object.keys(fill).length) await prisma.organisation.update({ where: { id: org.id }, data: fill });
  return fields;
}

// ---------------------------------------------------------------- reading

/** May this user see this document? */
async function canSee(user, doc) {
  if (user.role === 'ADMIN') return true;
  if (doc.organisationId) return user.organisationId === doc.organisationId;
  if (doc.volunteerId) {
    if (user.volunteerProfile?.id === doc.volunteerId) return true;
    // The face photo only: the restaurant or NGO of a task this rider is doing right now
    if (doc.kind === 'RIDER_FACE' && user.organisationId) {
      const task = await prisma.rescueTask.findFirst({
        where: {
          volunteerId: doc.volunteerId,
          status: { in: ['CLAIMED', 'PICKED_UP', 'LOCKED'] },
          allocation: { OR: [{ listing: { organisationId: user.organisationId } }, { request: { ngoId: user.organisationId } }] },
        },
        select: { id: true },
      });
      if (task) return true;
    }
    if (user.role === 'NGO' && user.organisationId) {
      const m = await prisma.riderMembership.findFirst({
        where: { volunteerId: doc.volunteerId, organisationId: user.organisationId, status: { in: ['PENDING', 'APPROVED', 'SUSPENDED'] } },
        select: { id: true },
      });
      return !!m;
    }
  }
  return false;
}

export async function getMeta(user, id) {
  const doc = await prisma.document.findUnique({ where: { id }, select: META });
  if (!doc) throw notFound('Document');
  if (!(await canSee(user, doc))) throw forbidden('You cannot see this document');
  return doc;
}

export async function getFile(user, id) {
  const doc = await prisma.document.findUnique({ where: { id } });
  if (!doc) throw notFound('Document');
  if (!(await canSee(user, doc))) throw forbidden('You cannot see this document');
  return doc;
}

export async function myDocuments(user) {
  const where = user.role === 'VOLUNTEER' ? { volunteerId: user.volunteerProfile?.id ?? -1 } : { organisationId: user.organisationId ?? -1 };
  return prisma.document.findMany({ where, select: META, orderBy: { createdAt: 'desc' } });
}

/** Latest document of each kind (older uploads of the same kind are kept as history). */
export function latestByKind(docs) {
  const out = {};
  for (const d of [...docs].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))) if (!out[d.kind]) out[d.kind] = d;
  return out;
}

export async function documentsOf({ organisationId, volunteerId }) {
  const docs = await prisma.document.findMany({ where: organisationId ? { organisationId } : { volunteerId }, select: META, orderBy: { createdAt: 'desc' } });
  return { all: docs, latest: latestByKind(docs) };
}
