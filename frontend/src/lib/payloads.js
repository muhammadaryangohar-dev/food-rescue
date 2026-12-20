// Builds request bodies from form values. Kept free of React so that
// tests/contract.test.js can check them against the backend's own Zod schemas.
import { fromLocalInput } from './format.js';

/** Drops '', undefined and (optionally) null so optional fields are simply absent. */
export function compact(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null));
}
const text = (v) => (typeof v === 'string' ? v.trim() : v);
const int = (v) => (v === '' || v === null || v === undefined ? undefined : Number(v));

function locationPart(f) {
  return compact({
    address: text(f.address),
    area: text(f.area),
    latitude: f.latitude ?? undefined,
    longitude: f.longitude ?? undefined,
  });
}

export function registerBody(kind, f) {
  const base = compact({ name: text(f.name), email: text(f.email), password: f.password, phone: text(f.phone) });
  if (kind === 'RIDER') {
    return {
      ...base,
      role: 'VOLUNTEER',
      volunteer: {
        ...compact({
          cnic: text(f.cnic),
          vehicleType: f.vehicleType,
          vehicleRegistration: text(f.vehicleRegistration),
          drivingLicenceNumber: text(f.drivingLicenceNumber),
          maxServings: int(f.maxServings),
          emergencyContactName: text(f.emergencyContactName),
          emergencyContactPhone: text(f.emergencyContactPhone),
          availability: text(f.availability),
          serviceArea: text(f.serviceArea),
          availableFromHour: int(f.availableFromHour),
          availableToHour: int(f.availableToHour),
          workRadiusKm: int(f.workRadiusKm),
        }),
        acceptConduct: f.acceptConduct === true,
      },
    };
  }
  const organisation = {
    ...compact({ name: text(f.orgName), contactPhone: text(f.contactPhone), contactEmail: text(f.contactEmail) }),
    ...locationPart(f),
  };
  if (kind === 'NGO') {
    return {
      ...base,
      role: 'NGO',
      organisation: {
        ...organisation,
        ...compact({
          ngoType: f.ngoType,
          beneficiaries: int(f.beneficiaries),
          dailyCapacity: int(f.dailyCapacity),
          serviceRadiusKm: int(f.serviceRadiusKm),
          description: text(f.description),
        }),
        showInDirectory: !!f.showInDirectory,
      },
    };
  }
  return {
    ...base,
    role: 'DONOR',
    donorType: kind,
    organisation: {
      ...organisation,
      // The licence number is optional: it is read from the uploaded certificate
      ...compact({
        city: f.city,
        licenceNumber: text(f.licenceNumber),
        licenceAuthority: text(f.licenceAuthority),
        licenceExpiresOn: f.licenceExpiresOn,
        ownerName: text(f.ownerName),
        ownerCnic: text(f.ownerCnic),
      }),
    },
  };
}

export function listingBody(f, { eventId } = {}) {
  return {
    ...compact({
      categoryId: int(f.categoryId),
      description: text(f.description),
      confirmedQuantity: int(f.confirmedQuantity),
      preparedAt: fromLocalInput(f.preparedAt),
      safeUntil: fromLocalInput(f.safeUntil),
      collectionDeadline: fromLocalInput(f.collectionDeadline),
      handlingNotes: text(f.handlingNotes),
      dietaryInfo: text(f.dietaryInfo),
      eventId: int(eventId),
    }),
    // Only send a location when the donor chose a different pickup point; the API
    // otherwise copies the business profile's address.
    ...(f.otherLocation ? locationPart(f) : {}),
    safetyConfirmed: f.safetyConfirmed === true,
  };
}

/**
 * Only the fields that changed. The API refuses edits to locked fields even if the
 * value is the same, so unchanged values must never be sent.
 */
export function changedFields(before, after) {
  return Object.fromEntries(Object.entries(after).filter(([k, v]) => v !== undefined && v !== before[k]));
}

export function requestBody(f) {
  return compact({
    categoryId: int(f.categoryId),
    requestedQuantity: int(f.requestedQuantity),
    requiredBy: fromLocalInput(f.requiredBy),
    notes: text(f.notes),
  });
}

/**
 * withPlans false leaves `plans` out: on an edit the server then rescales the existing dishes
 * to a new guest count, which it does not do when it receives a plan.
 */
export function eventBody(f, { withPlans = true } = {}) {
  return {
    ...compact({
      eventType: f.eventType,
      name: text(f.name),
      date: fromLocalInput(f.date),
      venue: text(f.venue),
      expectedGuests: int(f.expectedGuests),
      servingsPerGuest: int(f.servingsPerGuest),
    }),
    ...(withPlans ? { plans: planLines(f.plans) } : {}),
  };
}

/** The dish lines as the API wants them; also used to tell whether the plan was edited. */
export function planLines(plans) {
  return plans.filter((p) => p.foodItemId && p.plannedServings).map((p) => ({ foodItemId: Number(p.foodItemId), plannedServings: Number(p.plannedServings) }));
}

export function leftoversBody(rows, safetyConfirmed) {
  return {
    safetyConfirmed: rows.length > 0 ? safetyConfirmed === true : undefined,
    leftovers: rows.map((r) =>
      compact({
        categoryId: int(r.categoryId),
        description: text(r.description),
        quantity: int(r.quantity),
        safeUntil: fromLocalInput(r.safeUntil),
        collectionDeadline: fromLocalInput(r.collectionDeadline),
        handlingNotes: text(r.handlingNotes),
        dietaryInfo: text(r.dietaryInfo),
      }),
    ),
  };
}

export function actualsBody(foodItemId, day, f) {
  const body = compact({
    foodItemId,
    date: day,
    prepared: int(f.prepared),
    sold: int(f.sold),
    wasted: int(f.wasted),
    wasteReason: text(f.wasteReason),
    soldOut: !!f.soldOut,
  });
  // Customers turned away only on a sold-out day. Set after compact(), which drops nulls:
  // null is how an emptied field clears the earlier value
  body.missedDemand = f.soldOut ? int(f.missedDemand) ?? null : null;
  return body;
}
