// M1 Access and Accounts
import bcrypt from 'bcryptjs';
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { conflict, unauthorized, forbidden, badRequest } from '../../lib/errors.js';
import { publicUser, isVerified } from '../../lib/access.js';
import { notifyUsers, adminUserIds } from '../../lib/notify.js';
import { signToken, USER_INCLUDE } from '../../middleware/auth.js';
import { withAreaFallback } from '../../lib/areas.js';
import { startOfToday, ngoRuleErrors, authorityError } from './access.schemas.js';
import { normaliseCnic, cnicFingerprint, DEFAULT_CAPACITY } from '../../lib/riders.js';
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

/** Food Rider profile from the sign-up form: only the CNIC's fingerprint and last 4 digits are kept. */
function riderProfile({ cnic, acceptConduct, vehicleRegistration, ...rest }) {
  const digits = normaliseCnic(cnic);
  return {
    profile: {
      ...rest,
      maxServings: rest.maxServings ?? DEFAULT_CAPACITY[rest.vehicleType],
      cnicHash: cnicFingerprint(digits),
      cnicLast4: digits.slice(-4),
      conductAcceptedAt: new Date(),
    },
    vehicleRegistration: vehicleRegistration ?? null,
  };
}

/** Owner CNIC of a donor business: fingerprint + last 4 digits only, like a rider's. */
function ownerCnicFields(cnic) {
  if (!cnic) return {};
  const digits = normaliseCnic(cnic);
  return { ownerCnicHash: cnicFingerprint(digits), ownerCnicLast4: digits.slice(-4) };
}

export async function register(data) {
  const exists = await prisma.user.findUnique({ where: { email: data.email } });
  if (exists) throw conflict('An account with this email already exists');
  const riderData = data.role === 'VOLUNTEER' ? riderProfile(data.volunteer) : null;
  const rider = riderData?.profile ?? null;
  const digitsOnly = (p) => String(p ?? '').replace(/[^0-9]/g, '');
  if (rider && data.phone && digitsOnly(data.phone) === digitsOnly(rider.emergencyContactPhone)) {
    throw badRequest("The emergency contact must be someone else's phone number");
  }
  if (rider && (await prisma.volunteerProfile.findUnique({ where: { cnicHash: rider.cnicHash } }))) {
    throw conflict('A rider account with this CNIC already exists. One person can have only one account.');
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
const DONOR_ONLY_FIELDS = [...LICENCE_FIELDS, 'city', 'ownerName', 'ownerCnic'];
const NGO_FIELDS = ['ngoType', 'dailyCapacity', 'beneficiaries', 'serviceRadiusKm', 'description', 'showInDirectory'];
const sameValue = (a, b) => (a instanceof Date || b instanceof Date ? a?.getTime?.() === b?.getTime?.() : a === b);

export async function updateMe(user, data) {
  // A rider's emergency contact must stay someone else's number, whichever of the two changes
  if (user.volunteerProfile && (data.phone !== undefined || data.volunteer?.emergencyContactPhone !== undefined)) {
    const digits = (p) => String(p ?? '').replace(/[^0-9]/g, '');
    const ownPhone = data.phone !== undefined ? data.phone : user.phone;
    const emergency = data.volunteer?.emergencyContactPhone ?? user.volunteerProfile.emergencyContactPhone;
    if (ownPhone && emergency && digits(ownPhone) === digits(emergency)) {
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

      // A changed food licence must be checked again by an admin before the business can donate
      const licenceChanged = !isNgo && LICENCE_FIELDS.some((f) => changes[f] !== undefined && !sameValue(changes[f], user.organisation[f]));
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
      const { acceptConduct, vehicleRegistration, ...changes } = data.volunteer;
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
