// M1 Access and Accounts
import bcrypt from 'bcryptjs';
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { conflict, unauthorized, forbidden, badRequest } from '../../lib/errors.js';
import { pkDateLabel } from '../../lib/time.js';
import { publicUser, isVerified } from '../../lib/access.js';
import { notifyUsers, adminUserIds } from '../../lib/notify.js';
import { signToken, USER_INCLUDE } from '../../middleware/auth.js';
import { withAreaFallback } from '../../lib/areas.js';
import { startOfToday, ngoRuleErrors, authorityError } from './access.schemas.js';
import { normaliseCnic, cnicFingerprint, encryptCnic, capacityProblem, DEFAULT_CAPACITY } from '../../lib/riders.js';
import { samePhone } from '../../lib/validators.js';
import { cityOfArea, AUTHORITY_FOR_CITY } from '../../lib/access.js';
import { locateOrganisationLater, locationSourceOf } from '../../lib/geo.js';

const BCRYPT_ROUNDS = 10;

/** On profile edits: a new area without a map point moves the point to the area's centre. */
function areaChange(loc) {
  if (loc.area === undefined) return loc;
  if (loc.latitude != null && loc.longitude != null) return withAreaFallback(loc);
  return withAreaFallback({ ...loc, latitude: null, longitude: null });
}

function profileView(user) {
  return { ...publicUser(user), verified: isVerified(user) };
}

/**
 * Food Rider profile from the sign-up form. The CNIC is kept as a fingerprint (one account
 * per CNIC), the last 4 digits, and (since 2026-12-20) encrypted in full for the admin and NGOs.
 */
function riderProfile({ cnic, acceptConduct, vehicleRegistration, ...rest }) {
  const digits = normaliseCnic(cnic);
  return {
    profile: {
      ...rest,
      maxServings: rest.maxServings ?? DEFAULT_CAPACITY[rest.vehicleType],
      cnicHash: cnicFingerprint(digits),
      cnicLast4: digits.slice(-4),
      cnicEncrypted: encryptCnic(digits),
      conductAcceptedAt: new Date(),
    },
    vehicleRegistration: vehicleRegistration ?? null,
  };
}

/** Owner CNIC of a donor business: fingerprint, last 4 digits and the encrypted number, like a rider's. */
function ownerCnicFields(cnic) {
  if (!cnic) return {};
  const digits = normaliseCnic(cnic);
  return { ownerCnicHash: cnicFingerprint(digits), ownerCnicLast4: digits.slice(-4), ownerCnicEncrypted: encryptCnic(digits) };
}

/**
 * A rider re-enters the CNIC (so the admin and NGOs can see it in full). It must be the same
 * person: the fingerprint matches, or (for accounts whose fingerprint was made with an older
 * key) the last 4 digits match; a CNIC used by another account is refused.
 */
async function riderCnicChange(tx, profile, cnic) {
  const digits = normaliseCnic(cnic);
  const hash = cnicFingerprint(digits);
  if (profile.cnicLast4 && hash !== profile.cnicHash && digits.slice(-4) !== profile.cnicLast4) {
    throw badRequest('This is not the CNIC you registered with. Contact an administrator to change it.');
  }
  const other = await tx.volunteerProfile.findUnique({ where: { cnicHash: hash } });
  if (other && other.id !== profile.id) throw conflict('A rider account with this CNIC already exists. One person can have only one account.');
  return { cnicHash: hash, cnicLast4: digits.slice(-4), cnicEncrypted: encryptCnic(digits) };
}

export async function register(data) {
  if (data.role === 'VOLUNTEER') {
    const tooMuch = capacityProblem(data.volunteer.vehicleType, data.volunteer.maxServings);
    if (tooMuch) throw badRequest(tooMuch);
  }
  const exists = await prisma.user.findUnique({ where: { email: data.email } });
  if (exists) throw conflict('An account with this email already exists');
  const riderData = data.role === 'VOLUNTEER' ? riderProfile(data.volunteer) : null;
  const rider = riderData?.profile ?? null;
  if (rider && samePhone(data.phone, rider.emergencyContactPhone)) {
    throw badRequest("The emergency contact must be someone else's phone number");
  }
  if (rider && (await prisma.volunteerProfile.findUnique({ where: { cnicHash: rider.cnicHash } }))) {
    throw conflict('A rider account with this CNIC already exists. One person can have only one account.');
  }
  if (rider && riderData.vehicleRegistration && (await prisma.riderVehicle.findFirst({ where: { registrationNumber: riderData.vehicleRegistration } }))) {
    throw conflict("This vehicle registration number belongs to another rider's vehicle");
  }
  // The same business or NGO registered twice (same name in the same area)
  if (data.organisation) {
    const twin = await prisma.organisation.findFirst({ where: { name: { equals: data.organisation.name, mode: 'insensitive' }, area: { equals: data.organisation.area, mode: 'insensitive' } } });
    if (twin) throw conflict(`${twin.name} in ${twin.area} is already registered. Ask its account holder to add you, or contact an administrator.`);
  }
  let newOrganisationId = null;

  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  const user = await prisma.$transaction(async (tx) => {
    let organisationId = null;
    if (data.role === 'NGO' || data.role === 'DONOR') {
      const type = data.role === 'NGO' ? 'NGO' : data.donorType;
      const pinned = data.organisation.latitude != null && data.organisation.longitude != null;
      const org = withAreaFallback(data.organisation);
      const shared = {
        name: org.name, type, address: org.address, area: org.area, latitude: org.latitude ?? null, longitude: org.longitude ?? null,
        locationSource: locationSourceOf(org, pinned),
      };
      // NGO contacts may become public (directory), so they are never filled in from the
      // personal account; a donor business's contact defaults to the account holder.
      const extra =
        type === 'NGO'
          ? {
              ngoType: org.ngoType, dailyCapacity: org.dailyCapacity, beneficiaries: org.beneficiaries, serviceRadiusKm: org.serviceRadiusKm,
              description: org.description ?? null, showInDirectory: org.showInDirectory,
              contactPhone: org.contactPhone ?? null, contactEmail: org.contactEmail ?? null,
            }
          : (() => {
              // The city decides the authority (IFA for Islamabad, PFA for Rawalpindi)
              const city = org.city ?? cityOfArea(org.area);
              return {
                city,
                licenceNumber: org.licenceNumber ?? null,
                licenceAuthority: org.licenceAuthority ?? AUTHORITY_FOR_CITY[city],
                licenceExpiresOn: org.licenceExpiresOn ?? null,
                ownerName: org.ownerName ?? null,
                ...ownerCnicFields(org.ownerCnic),
                contactPhone: org.contactPhone ?? data.phone ?? null, contactEmail: org.contactEmail ?? data.email,
              };
            })();
      if (extra.licenceNumber) {
        const taken = await tx.organisation.findFirst({ where: { licenceAuthority: extra.licenceAuthority, licenceNumber: extra.licenceNumber } });
        if (taken) throw conflict('A business with this food licence number is already registered');
      }
      const created = await tx.organisation.create({ data: { ...shared, ...extra } });
      organisationId = created.id;
      newOrganisationId = created.id;
    }

    const u = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        phone: data.phone,
        role: data.role,
        donorType: data.role === 'DONOR' ? data.donorType : null,
        organisationId,
      },
    });

    if (data.role === 'VOLUNTEER') {
      // The admin checks a new rider first (CNIC, name, driving licence, vehicle papers);
      // after that the rider applies to up to 3 NGOs, which approve them
      const profile = await tx.volunteerProfile.create({ data: { userId: u.id, ...rider } });
      await tx.riderVehicle.create({
        data: { volunteerId: profile.id, type: rider.vehicleType, registrationNumber: riderData.vehicleRegistration, maxServings: rider.maxServings ?? DEFAULT_CAPACITY[rider.vehicleType], isActive: true },
      });
      await notifyUsers(tx, await adminUserIds(tx), {
        type: 'VERIFICATION_NEEDED',
        message: `New Food Rider "${data.name}" is waiting for the admin check (CNIC, name, driving licence and vehicle papers).`,
        link: '/admin/verifications',
      });
      return tx.user.findUnique({ where: { id: u.id }, include: USER_INCLUDE });
    }

    await notifyUsers(tx, await adminUserIds(tx), {
      type: 'VERIFICATION_NEEDED',
      message:
        data.role === 'DONOR'
          ? `New donor business "${data.organisation.name}" is waiting for verification. Check its food authority certificate before approving.`
          : `New ${data.role.toLowerCase()} account "${data.name}" is waiting for verification.`,
      link: '/admin/verifications',
    });

    return tx.user.findUnique({ where: { id: u.id }, include: USER_INCLUDE });
  }, TX_OPTIONS);

  if (newOrganisationId) locateOrganisationLater(newOrganisationId);
  return { token: signToken(user), user: profileView(user) };
}

const PORTAL_NAMES = { RESTAURANT: 'restaurant', MARQUEE_CATERER: 'marquee / caterer', NGO: 'NGO', VOLUNTEER: 'Food Rider', ADMIN: 'admin' };
const portalOf = (user) => (user.role === 'DONOR' ? user.donorType : user.role);

export async function login({ email, password, portal }) {
  const user = await prisma.user.findUnique({ where: { email }, include: USER_INCLUDE });
  // Same message for "no such user" and "wrong password" so attackers cannot probe emails
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw unauthorized('Incorrect email or password');
  if (!user.active) throw forbidden('Your account has been deactivated. Contact an administrator.');
  // Separate logins per role: only checked after the password, so it reveals nothing to a stranger
  if (portal && portalOf(user) !== portal) {
    throw forbidden(`This is a ${PORTAL_NAMES[portalOf(user)]} account. Use the ${PORTAL_NAMES[portalOf(user)]} login page.`);
  }
  if (user.organisation?.blockedAt) {
    throw forbidden(`${user.organisation.name} has been blocked by an administrator${user.organisation.blockReason ? `: ${user.organisation.blockReason}` : ''}. Contact an administrator.`);
  }
  return { token: signToken(user), user: profileView(user) };
}

export function me(user) {
  return profileView(user);
}

const LICENCE_FIELDS = ['licenceNumber', 'licenceAuthority', 'licenceExpiresOn'];
const DONOR_ONLY_FIELDS = [...LICENCE_FIELDS, 'city', 'ownerName', 'ownerCnic', 'partnerListed'];
const NGO_FIELDS = ['ngoType', 'dailyCapacity', 'beneficiaries', 'serviceRadiusKm', 'description', 'showInDirectory'];
const sameValue = (a, b) => (a instanceof Date || b instanceof Date ? a?.getTime?.() === b?.getTime?.() : a === b);

export async function updateMe(user, data) {
  // A rider's emergency contact must stay someone else's number, whichever of the two changes
  if (user.volunteerProfile && (data.phone !== undefined || data.volunteer?.emergencyContactPhone !== undefined)) {
    const ownPhone = data.phone !== undefined ? data.phone : user.phone;
    const emergency = data.volunteer?.emergencyContactPhone ?? user.volunteerProfile.emergencyContactPhone;
    if (samePhone(ownPhone, emergency)) {
      throw badRequest("The emergency contact must be someone else's phone number");
    }
  }
  await prisma.$transaction(async (tx) => {
    if (data.name !== undefined || data.phone !== undefined) {
      await tx.user.update({ where: { id: user.id }, data: { name: data.name, phone: data.phone } });
    }
    if (data.organisation) {
      if (!user.organisationId) throw badRequest('You do not belong to an organisation');
      const isNgo = user.organisation.type === 'NGO';
      const pinned = data.organisation.latitude != null && data.organisation.longitude != null;
      const { ownerCnic, ...changes } = areaChange(data.organisation);
      const wrong = (isNgo ? DONOR_ONLY_FIELDS : NGO_FIELDS).filter((f) => (f === 'ownerCnic' ? ownerCnic : changes[f]) !== undefined);
      if (wrong.length) throw badRequest(`${isNgo ? 'NGOs' : 'Donor businesses'} cannot set: ${wrong.join(', ')}`);
      if (isNgo) {
        const errors = ngoRuleErrors({ ...user.organisation, ...changes });
        if (errors.length) throw badRequest(errors[0].message);
      } else {
        if (changes.area !== undefined && changes.city === undefined) changes.city = cityOfArea(changes.area);
        const wrongAuthority = authorityError(changes.city ?? user.organisation.city, changes.licenceAuthority ?? user.organisation.licenceAuthority);
        if (wrongAuthority && (changes.city !== undefined || changes.licenceAuthority !== undefined)) throw badRequest(wrongAuthority);
        Object.assign(changes, ownerCnicFields(ownerCnic));
      }
      if (changes.address !== undefined || changes.area !== undefined || pinned) {
        changes.locationSource = pinned ? 'MAP' : changes.latitude != null ? 'AREA' : user.organisation.locationSource;
      }

      // An NGO cannot lower its daily capacity below servings it has already requested for a day
      if (isNgo && changes.dailyCapacity !== undefined && changes.dailyCapacity < (user.organisation.dailyCapacity ?? Infinity)) {
        const open = await tx.nGORequest.findMany({ where: { ngoId: user.organisationId, status: { in: ['OPEN', 'FULFILLED'] }, requiredBy: { gt: new Date() } }, select: { requiredBy: true, requestedQuantity: true } });
        const perDay = new Map();
        for (const r of open) perDay.set(pkDateLabel(r.requiredBy), (perDay.get(pkDateLabel(r.requiredBy)) ?? 0) + r.requestedQuantity);
        const [day, most] = [...perDay].sort((x, y) => y[1] - x[1])[0] ?? [];
        if (most > changes.dailyCapacity) throw badRequest(`You already requested ${most} servings for ${day}. Lower or cancel those requests first, or keep the capacity at ${most} or more.`);
      }
      // A changed food licence, or a new business name (it must match the certificate), must be
      // checked again by an admin before the business can donate
      const licenceChanged = !isNgo && [...LICENCE_FIELDS, 'name'].some((f) => changes[f] !== undefined && !sameValue(changes[f], user.organisation[f]));
      if (!isNgo && changes.licenceNumber && changes.licenceNumber !== user.organisation.licenceNumber) {
        const other = await tx.organisation.findFirst({ where: { licenceNumber: changes.licenceNumber, licenceAuthority: changes.licenceAuthority ?? user.organisation.licenceAuthority, id: { not: user.organisationId } } });
        if (other) throw conflict('This food licence number is already registered to another business');
      }
      if (licenceChanged && changes.licenceExpiresOn && changes.licenceExpiresOn < startOfToday()) {
        throw badRequest('This food licence has already expired');
      }
      await tx.organisation.update({
        where: { id: user.organisationId },
        data: { ...changes, ...(licenceChanged ? { verificationStatus: 'PENDING' } : {}) },
      });
      if (licenceChanged) {
        await notifyUsers(tx, await adminUserIds(tx), {
          type: 'VERIFICATION_NEEDED',
          message: `"${user.organisation.name}" updated its food licence and must be verified again before it can donate.`,
          link: '/admin/verifications',
        });
      }
    }
    if (data.volunteer) {
      if (!user.volunteerProfile) throw badRequest('You are not a Food Rider');
      const { acceptConduct, vehicleRegistration, cnic, ...changes } = data.volunteer;
      // The vehicle (and so the capacity) cannot change in the middle of a delivery
      if (changes.vehicleType !== undefined || changes.maxServings !== undefined) {
        const busy = await tx.rescueTask.count({ where: { volunteerId: user.volunteerProfile.id, status: { in: ['CLAIMED', 'PICKED_UP', 'LOCKED'] } } });
        if (busy) throw conflict('Finish or give back your current tasks before changing your vehicle');
        const tooMuch = capacityProblem(changes.vehicleType ?? user.volunteerProfile.vehicleType, changes.maxServings ?? (changes.vehicleType ? null : user.volunteerProfile.maxServings));
        if (tooMuch) throw badRequest(tooMuch);
      }
      if (cnic) Object.assign(changes, await riderCnicChange(tx, user.volunteerProfile, cnic));
      // A new vehicle without a new capacity gets that vehicle's usual capacity
      if (changes.vehicleType && changes.maxServings === undefined && changes.vehicleType !== user.volunteerProfile.vehicleType) {
        changes.maxServings = DEFAULT_CAPACITY[changes.vehicleType];
      }
      if (acceptConduct && !user.volunteerProfile.conductAcceptedAt) changes.conductAcceptedAt = new Date();
      await tx.volunteerProfile.update({ where: { userId: user.id }, data: changes });
      // The profile's vehicle IS the active vehicle: keep the vehicles list in step
      if (changes.vehicleType || changes.maxServings !== undefined || vehicleRegistration !== undefined) {
        const vehicle = { type: changes.vehicleType, maxServings: changes.maxServings, registrationNumber: vehicleRegistration };
        const active = await tx.riderVehicle.findFirst({ where: { volunteerId: user.volunteerProfile.id, isActive: true } });
        if (active) await tx.riderVehicle.update({ where: { id: active.id }, data: vehicle });
        else {
          const fresh = await tx.volunteerProfile.findUnique({ where: { userId: user.id } });
          await tx.riderVehicle.create({ data: { volunteerId: fresh.id, type: fresh.vehicleType, maxServings: fresh.maxServings ?? DEFAULT_CAPACITY[fresh.vehicleType], registrationNumber: vehicleRegistration ?? null, isActive: true } });
        }
      }
      if (changes.drivingLicenceNumber && changes.drivingLicenceNumber !== user.volunteerProfile.drivingLicenceNumber) {
        await notifyUsers(tx, await adminUserIds(tx), {
          type: 'VERIFICATION_NEEDED',
          message: `Food Rider ${user.name} changed their driving licence number. Check it.`,
          link: '/admin/verifications',
        });
      }
    }
  }, TX_OPTIONS);
  if (data.organisation && (data.organisation.address !== undefined || data.organisation.area !== undefined)) locateOrganisationLater(user.organisationId);
  const fresh = await prisma.user.findUnique({ where: { id: user.id }, include: USER_INCLUDE });
  return profileView(fresh);
}

export async function changePassword(user, { currentPassword, newPassword }) {
  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw badRequest('Current password is incorrect');
  const updated = await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) } });
  // Every older token is now invalid (see passwordStamp); hand this device a fresh one
  return { message: 'Password changed. You have been logged out on your other devices.', token: signToken(updated) };
}
