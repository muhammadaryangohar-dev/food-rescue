// Profile and password. Only changed fields are sent: for a donor, touching a
// licence field sends the business back to "waiting for verification".
import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bike, Building2, Car, FileText, KeyRound, UserRound } from 'lucide-react';
import { authApi, documentApi, riderApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { CITY_AUTHORITY, DOCUMENT_LABEL, DONOR_TYPE_LABEL, NGO_TYPE_LABEL, ROLE_LABEL, VEHICLE_CAPACITY, VEHICLE_CHOICES, VEHICLE_LABEL } from '../../lib/constants.js';
import { DocumentList, DocumentUploader } from '../../components/domain/Documents.jsx';
import { changedFields } from '../../lib/payloads.js';
import { Button, Checkbox, ConfirmDialog, Facts, Field, FormError, Input, PageHeader, Panel, PasswordInput, Select, Status, Textarea, cx } from '../../components/ui/index.jsx';
import { Avatar } from '../../components/ui/dashboard.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import RiderFields, { CONDUCT, isEmail, isPhone, riderErrors } from '../../components/domain/RiderFields.jsx';
import { MESSAGES, isCnic, isDrivingLicence, isOrgName, isPersonName, isVehicleRegistration, isWhole } from '../../lib/validate.js';
import { pkDate } from '../../lib/format.js';
import { VerificationNotice } from '../../components/domain/Common.jsx';

/** Saves the profile; server field errors (e.g. organisation.ownerName) go next to their fields. */
function useSaver(setFieldErrors) {
  const t = useT();
  const { setUser } = useAuth();
  const [run, pending] = useAction();
  const [error, setError] = useState(null);
  const save = (body, success = t('Saved.')) => {
    setError(null);
    return run(() => authApi.updateMe(body), { success, onDone: setUser, onError: (e) => { setError(e); if (e.fieldErrors) setFieldErrors?.((v) => ({ ...v, ...e.fieldErrors })); return true; } });
  };
  return { save, pending, error, setError };
}

function AccountForm() {
  const t = useT();
  const { user } = useAuth();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [errors, setErrors] = useState({});
  const { save, pending, error } = useSaver(setErrors);
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (name.trim().length < 2) found.name = t('Name is required');
    else if (!isPersonName(name)) found.name = MESSAGES.personName;
    if (phone && !isPhone(phone)) found.phone = MESSAGES.phone;
    if (user.role === 'VOLUNTEER' && !phone.trim()) found.phone = t('Food Riders need a mobile number');
    setErrors(found);
    if (Object.keys(found).length) return;
    save({ name: name.trim(), phone: phone.trim() || null });
  };
  return (
    <Panel>
      <h2 className="mb-4 text-xl font-bold">{t('Your account')}</h2>
      <Facts className="mb-5" items={[[t('Email'), user.email], [t('Role'), t(user.role === 'DONOR' ? DONOR_TYPE_LABEL[user.donorType] : ROLE_LABEL[user.role])]]} />
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError error={error} /></div>
        <Field label={t('Full name')} error={errors.name && t(errors.name)}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} /></Field>
        <Field label={t('Phone')} error={errors.phone && t(errors.phone)}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={16} placeholder="0300-1234567" /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">{t('Save account')}</Button>
      </form>
    </Panel>
  );
}

// Changing any of these (the name must match the certificate) sends the business back for checking
const LICENCE_KEYS = ['licenceNumber', 'licenceAuthority', 'licenceExpiresOn', 'city', 'name'];

function orgValues(org, isNgo) {
  const base = {
    name: org.name, address: org.address, area: org.area, latitude: org.latitude, longitude: org.longitude,
    contactPhone: org.contactPhone ?? '', contactEmail: org.contactEmail ?? '',
  };
  return isNgo
    ? { ...base, ngoType: org.ngoType ?? '', beneficiaries: String(org.beneficiaries ?? ''), dailyCapacity: String(org.dailyCapacity ?? ''), serviceRadiusKm: String(org.serviceRadiusKm ?? ''), description: org.description ?? '', showInDirectory: org.showInDirectory }
    : { ...base, city: org.city ?? 'Islamabad', licenceNumber: org.licenceNumber ?? '', licenceAuthority: org.licenceAuthority ?? CITY_AUTHORITY[org.city ?? 'Islamabad'], licenceExpiresOn: org.licenceExpiresOn?.slice(0, 10) ?? '', ownerName: org.ownerName ?? '', ownerCnic: '', partnerListed: !!org.partnerListed };
}

function orgChanges(before, now) {
  const changes = changedFields(before, now);
  // A new area without a new map point lets the server use that area's centre
  if ('area' in changes && now.latitude == null) { delete changes.latitude; delete changes.longitude; }
  for (const key of ['beneficiaries', 'dailyCapacity', 'serviceRadiusKm']) if (key in changes) changes[key] = Number(changes[key]);
  for (const key of ['contactPhone', 'contactEmail', 'description', 'licenceExpiresOn']) if (changes[key] === '') changes[key] = null;
  for (const key of ['licenceNumber', 'ownerName', 'ownerCnic']) if (changes[key] === '') delete changes[key];
  return changes;
}

function OrganisationForm() {
  const t = useT();
  const tr = (message) => message && t(message);
  const { user } = useAuth();
  const isNgo = user.role === 'NGO';
  const [f, setF] = useState(() => orgValues(user.organisation, isNgo));
  const [errors, setErrors] = useState({});
  const [confirm, setConfirm] = useState(null);
  const { save, pending, error } = useSaver(setErrors);
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const bind = (key) => ({ value: f[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if ((f.name ?? '').trim().length < 2) found['organisation.name'] = t('Organisation name is required');
    else if (!isOrgName(f.name)) found['organisation.name'] = MESSAGES.orgName;
    if ((f.address ?? '').trim().length < 3) found['organisation.address'] = t('Address is required');
    if (!(f.area ?? '').trim()) found['organisation.area'] = t('Area is required');
    if (f.contactPhone && !isPhone(f.contactPhone)) found['organisation.contactPhone'] = MESSAGES.phone;
    if (f.contactEmail && !isEmail(f.contactEmail)) found['organisation.contactEmail'] = t('Enter a valid email address');
    if (isNgo) {
      if (!isWhole(f.beneficiaries, 1)) found['organisation.beneficiaries'] = t('People served: a whole number from 1');
      if (!isWhole(f.dailyCapacity, 1)) found['organisation.dailyCapacity'] = t('Daily capacity: a whole number from 1');
      else if (isWhole(f.beneficiaries, 1) && Number(f.dailyCapacity) > Number(f.beneficiaries) * 3) found['organisation.dailyCapacity'] = t('At most 3 servings per person served ({n})', { n: Number(f.beneficiaries) * 3 });
      if (!(Number(f.serviceRadiusKm) >= 0.5 && Number(f.serviceRadiusKm) <= 200)) found['organisation.serviceRadiusKm'] = t('Between 0.5 and 200 km');
      if (f.showInDirectory && !f.contactPhone && !f.contactEmail) found['organisation.contactPhone'] = t('Add a public contact phone or email to appear in the NGO directory');
    } else {
      if (f.licenceAuthority !== CITY_AUTHORITY[f.city]) found['organisation.licenceAuthority'] = t('{city} businesses need a {authority} certificate', { city: t(f.city), authority: t(CITY_AUTHORITY[f.city]) });
      if (f.ownerCnic && !isCnic(f.ownerCnic)) found['organisation.ownerCnic'] = MESSAGES.cnic;
      if (f.ownerName && !isPersonName(f.ownerName)) found['organisation.ownerName'] = t("Owner's name: {problem}", { problem: t(MESSAGES.personName).toLowerCase() });
      if (f.licenceNumber && (f.licenceNumber.trim().length < 3 || f.licenceNumber.trim().length > 50)) found['organisation.licenceNumber'] = t('The licence number must be 3 to 50 characters');
      if (f.licenceExpiresOn && f.licenceExpiresOn < pkDate()) found['organisation.licenceExpiresOn'] = t('This licence has already expired');
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    const changes = orgChanges(orgValues(user.organisation, isNgo), f);
    if (Object.keys(changes).length === 0) return;
    if (!isNgo && LICENCE_KEYS.some((k) => k in changes)) setConfirm(changes);
    else save({ organisation: changes }, t('Organisation saved.'));
  };

  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t('Organisation')}</h2>
        <Status value={user.organisation.verificationStatus} />
      </div>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        <Field label={t('Name')} error={tr(errors['organisation.name'])}><Input {...bind('name')} maxLength={150} /></Field>
        <LocationFields values={f} set={set} errors={errors} prefix="organisation." />
        <div className="grid gap-4 sm:grid-cols-2">
          {isNgo ? (
            <>
              <Field label={t('Type of NGO')}><Select {...bind('ngoType')} options={Object.entries(NGO_TYPE_LABEL).map(([k, v]) => [k, t(v)])} /></Field>
              <Field label={t('People served per day')} error={tr(errors['organisation.beneficiaries'])}><Input type="number" min={1} max={100000} step={1} {...bind('beneficiaries')} /></Field>
              <Field label={t('Daily capacity (servings)')} error={tr(errors['organisation.dailyCapacity'])}><Input type="number" min={1} max={100000} step={1} {...bind('dailyCapacity')} /></Field>
              <Field label={t('Service radius (km)')} error={tr(errors['organisation.serviceRadiusKm'])}><Input type="number" min={0.5} max={200} step="0.5" {...bind('serviceRadiusKm')} /></Field>
              <Field label={t('About your work')} optional className="sm:col-span-2"><Textarea {...bind('description')} maxLength={500} /></Field>
            </>
          ) : (
            <>
              <Field label={t('City')}><Select value={f.city} onChange={(e) => set({ city: e.target.value, licenceAuthority: CITY_AUTHORITY[e.target.value] })} options={Object.keys(CITY_AUTHORITY).map((c) => [c, t(c)])} /></Field>
              <Field label={t('Issuing authority')} error={tr(errors['organisation.licenceAuthority'])}><Select {...bind('licenceAuthority')} options={Object.values(CITY_AUTHORITY).map((a) => [a, t(a)])} /></Field>
              <Field label={t('Food licence number')} optional hint={t('Read from your certificate if empty.')} error={tr(errors['organisation.licenceNumber'])}><Input {...bind('licenceNumber')} maxLength={50} /></Field>
              <Field label={t('Licence expires on')} optional error={tr(errors['organisation.licenceExpiresOn'])}><Input type="date" min={pkDate()} {...bind('licenceExpiresOn')} /></Field>
              <Field label={t("Owner's name")} error={tr(errors['organisation.ownerName'])}><Input {...bind('ownerName')} maxLength={100} /></Field>
              <Field label={t("Owner's CNIC")} optional hint={user.organisation.ownerCnicLast4 ? t('On file: ends in {digits}. Type it again so the administrator can see it in full (stored encrypted).', { digits: user.organisation.ownerCnicLast4 }) : t('Stored encrypted. Only the administrator can see it.')} error={tr(errors['organisation.ownerCnic'])}><Input inputMode="numeric" placeholder="12345-1234567-1" {...bind('ownerCnic')} maxLength={15} /></Field>
            </>
          )}
          <Field label={isNgo ? t('Public contact phone') : t('Contact phone')} optional error={tr(errors['organisation.contactPhone'])}><Input type="tel" {...bind('contactPhone')} maxLength={16} /></Field>
          <Field label={isNgo ? t('Public contact email') : t('Contact email')} optional error={tr(errors['organisation.contactEmail'])}><Input type="email" {...bind('contactEmail')} maxLength={254} /></Field>
          {!isNgo && <Checkbox className="sm:col-span-2" label={t('Show us on the Partners page')} hint={t('People see your name, area, meals given to NGOs and your partner badge, so they can choose restaurants and marquees that share food. Never your leftovers or daily figures. Only verified businesses that have donated appear.')} checked={f.partnerListed} onChange={(e) => set({ partnerListed: e.target.checked })} />}
          {isNgo && <Checkbox className="sm:col-span-2" label={t('List us in the public NGO directory')} hint={t('Shows name, type, area, description and public contact. Never your address. Only verified NGOs appear.')} checked={f.showInDirectory} onChange={(e) => set({ showInDirectory: e.target.checked })} />}
        </div>
        <Button type="submit" loading={!!pending} className="justify-self-start">{t('Save organisation')}</Button>
      </form>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title={t('Send the licence for checking again?')} confirmLabel={t('Save and re-verify')} pending={!!pending}
        onConfirm={() => save({ organisation: confirm }, t('Saved. An administrator will check the new licence.'))}>
        {t('Changing your food licence or business name puts your business back to "waiting for approval". You cannot post food until an administrator verifies it.')}
      </ConfirmDialog>
    </Panel>
  );
}

export function riderValues(p) {
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    vehicleType: s(p.vehicleType), maxServings: s(p.maxServings), drivingLicenceNumber: s(p.drivingLicenceNumber), emergencyContactName: s(p.emergencyContactName), emergencyContactPhone: s(p.emergencyContactPhone),
    serviceArea: s(p.serviceArea), availability: s(p.availability), availableFromHour: s(p.availableFromHour), availableToHour: s(p.availableToHour), workRadiusKm: s(p.workRadiusKm),
    cnic: '',
  };
}

export function riderChanges(before, now) {
  const changes = changedFields(before, now);
  for (const key of ['maxServings', 'workRadiusKm']) {
    if (key in changes) {
      if (changes[key] === '') delete changes[key];
      else changes[key] = Number(changes[key]);
    }
  }
  if ('vehicleType' in changes && !changes.vehicleType) delete changes.vehicleType;
  if ('drivingLicenceNumber' in changes && !changes.drivingLicenceNumber) delete changes.drivingLicenceNumber;
  if ('cnic' in changes && !changes.cnic) delete changes.cnic;
  if ('availableFromHour' in changes || 'availableToHour' in changes) {
    changes.availableFromHour = now.availableFromHour === '' ? null : Number(now.availableFromHour);
    changes.availableToHour = now.availableToHour === '' ? null : Number(now.availableToHour);
  }
  return changes;
}

function RiderForm() {
  const t = useT();
  const tr = (message) => message && t(message);
  const { user } = useAuth();
  const profile = user.volunteerProfile;
  const [f, setF] = useState(() => riderValues(profile));
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState({});
  const { save, pending, error } = useSaver(setErrors);
  const submit = (e) => {
    e.preventDefault();
    const found = riderErrors(f, t);
    if (!f.drivingLicenceNumber.trim()) found['volunteer.drivingLicenceNumber'] = t('Enter your driving licence number');
    else if (!isDrivingLicence(f.drivingLicenceNumber)) found['volunteer.drivingLicenceNumber'] = MESSAGES.drivingLicence;
    if (f.cnic && !isCnic(f.cnic)) found['volunteer.cnic'] = MESSAGES.cnic;
    setErrors(found);
    if (Object.keys(found).length) return;
    const changes = riderChanges(riderValues(profile), f);
    if (accept) changes.acceptConduct = true;
    if (Object.keys(changes).length) save({ volunteer: changes }, t('Rider details saved.'));
  };
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">{t('Rider details')}</h2>
      <p className="mb-5 text-sm text-ink-soft">{t('CNIC on file ends in {digits}.', { digits: profile.cnicLast4 ?? t('not given') })}</p>
      <form onSubmit={submit} noValidate className="grid gap-6">
        <FormError error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Driving licence number')} hint={t('As printed on your licence, e.g. ISB-123456. The administrator checks it.')} error={tr(errors['volunteer.drivingLicenceNumber'])}><Input value={f.drivingLicenceNumber} onChange={(e) => setF((v) => ({ ...v, drivingLicenceNumber: e.target.value }))} maxLength={20} /></Field>
          <Field label={t('Confirm your CNIC')} optional hint={t('Type your CNIC again so the administrator and your NGOs can see it in full (stored encrypted). It must be the one you registered with.')} error={tr(errors['volunteer.cnic'])}><Input inputMode="numeric" placeholder="12345-1234567-1" autoComplete="off" value={f.cnic} onChange={(e) => setF((v) => ({ ...v, cnic: e.target.value }))} maxLength={15} /></Field>
        </div>
        <RiderFields values={f} set={(patch) => setF((v) => ({ ...v, ...patch }))} errors={errors} />
        {!profile.conductAcceptedAt && (
          <div className="rounded-lg bg-sand p-4">
            <ul className="mb-3 list-disc pl-5 text-sm">{CONDUCT.map((c) => <li key={c}>{t(c)}</li>)}</ul>
            <Checkbox label={t('I accept the Food Rider code of conduct')} checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          </div>
        )}
        <Button type="submit" loading={!!pending} className="justify-self-start">{t('Save rider details')}</Button>
      </form>
    </Panel>
  );
}

/** Uploaded documents: certificate and owner CNIC (donors), CNIC, face, licence (riders). */
function DocumentsPanel() {
  const t = useT();
  const { user } = useAuth();
  const query = useApi(() => documentApi.mine(), [], { poll: 20_000 });
  const rider = user.role === 'VOLUNTEER';
  // A rider's documents are all asked for together, vehicle papers included (for the vehicle in use)
  const vehicles = useApi(() => riderApi.vehicles(), [], { enabled: rider });
  const activeVehicle = vehicles.data?.find((v) => v.isActive);
  const kinds = rider ? ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE', 'VEHICLE_DOCUMENT'] : user.role === 'DONOR' ? ['FOOD_CERTIFICATE', 'OWNER_CNIC'] : [];
  const hasVehicleDoc = (query.data ?? []).some((d) => d.kind === 'VEHICLE_DOCUMENT' && (!activeVehicle || d.vehicleId === activeVehicle.id));
  const have = new Set((query.data ?? []).map((d) => d.kind).filter((k) => k !== 'VEHICLE_DOCUMENT'));
  if (hasVehicleDoc) have.add('VEHICLE_DOCUMENT');
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">{t('Documents')}</h2>
      <p className="text-ink-soft mb-4 text-sm">{rider ? t('The administrator needs all four before approving you. Only administrators and the NGOs you apply to can see them.') : t('Only administrators can see these. A new certificate is read automatically; an administrator checks it.')}</p>
      <div className="grid gap-4">
        {kinds.map((kind) => (
          <div key={kind} className="rounded-lg border border-line p-4">
            <p className="mb-2 font-semibold">{t(DOCUMENT_LABEL[kind])} {have.has(kind) ? <span className="text-green text-sm">{t('(uploaded)')}</span> : <span className="text-danger text-sm">{t('(missing)')}</span>}</p>
            {kind === 'VEHICLE_DOCUMENT' && !activeVehicle
              ? <p className="text-ink-soft text-sm">{t('Add your vehicle under Vehicles first.')}</p>
              : <DocumentUploader kind={kind} vehicleId={kind === 'VEHICLE_DOCUMENT' ? activeVehicle.id : undefined} label={have.has(kind) ? t('Upload a newer one') : t('Choose a file')} onDone={query.reload} />}
          </div>
        ))}
      </div>
      <h3 className="mt-6 mb-2 font-bold">{t('Uploaded')}</h3>
      <DocumentList documents={query.data ?? []} />
    </Panel>
  );
}

/** A rider's vehicles: add, switch (capacity follows), remove, vehicle papers (item 32). */
function VehiclesPanel() {
  const t = useT();
  const tr = (message) => message && t(message);
  const { refresh } = useAuth();
  const query = useApi(() => riderApi.vehicles(), []);
  const [form, setForm] = useState({ type: 'MOTORBIKE', registrationNumber: '', maxServings: '' });
  const [errors, setErrors] = useState({});
  const [run, pending] = useAction();
  const reload = async () => { await query.reload(); await refresh(); };
  const change = (patch) => { setForm((x) => ({ ...x, ...patch })); setErrors({}); };
  const add = (e) => {
    e.preventDefault();
    const found = {};
    if (form.registrationNumber.trim() && !isVehicleRegistration(form.registrationNumber)) found.registrationNumber = MESSAGES.vehicleRegistration;
    if (String(form.maxServings).trim() !== '' && !isWhole(form.maxServings, 1, 500)) found.maxServings = t('A whole number from 1 to 500');
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = { type: form.type, ...(form.registrationNumber.trim() ? { registrationNumber: form.registrationNumber.trim() } : {}), ...(form.maxServings ? { maxServings: Number(form.maxServings) } : {}) };
    run(() => riderApi.addVehicle(body), {
      success: t('Vehicle added.'),
      onDone: async () => { setForm({ type: 'MOTORBIKE', registrationNumber: '', maxServings: '' }); await reload(); },
      onError: (err) => { const fe = err.fieldErrors ?? {}; if (!fe.registrationNumber && !fe.maxServings) return false; setErrors(fe); return true; },
    });
  };
  return (
    <Panel>
      <h2 className="mb-4 text-xl font-bold">{t('Vehicles')}</h2>
      <ul className="divide-line mb-6 divide-y">
        {(query.data ?? []).map((v) => (
          <li key={v.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{t(VEHICLE_LABEL[v.type])}{v.registrationNumber ? ` · ${v.registrationNumber}` : ''} · {t('up to {n} servings', { n: v.maxServings })} {v.isActive && <Status value="ACCEPTED" label={t('In use')} />}</p>
              <span className="flex gap-2">
                {!v.isActive && <Button size="sm" variant="quiet" loading={pending === `a${v.id}`} onClick={() => run(() => riderApi.activateVehicle(v.id), { key: `a${v.id}`, success: t('You now ride with this vehicle.'), onDone: reload })}>{t('Use this one')}</Button>}
                {!v.isActive && <Button size="sm" variant="danger" loading={pending === `r${v.id}`} onClick={() => run(() => riderApi.removeVehicle(v.id), { key: `r${v.id}`, success: t('Vehicle removed.'), onDone: reload })}>{t('Remove')}</Button>}
              </span>
            </div>
            <p className="text-ink-soft text-sm">{t('Papers:')} {v.documents?.length ? t('{n} uploaded', { n: v.documents.length }) : t('not uploaded')}</p>
            <div className="mt-2"><DocumentUploader kind="VEHICLE_DOCUMENT" vehicleId={v.id} label={t('Registration papers')} onDone={query.reload} /></div>
          </li>
        ))}
      </ul>
      <form onSubmit={add} noValidate className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <Field label={t('Add a vehicle')}><Select value={form.type} onChange={(e) => change({ type: e.target.value, maxServings: '' })} options={VEHICLE_CHOICES.map((v) => [v, t(VEHICLE_LABEL[v])])} /></Field>
        <Field label={t('Registration')} optional error={tr(errors.registrationNumber)}><Input value={form.registrationNumber} onChange={(e) => change({ registrationNumber: e.target.value })} maxLength={20} placeholder="LEB-1234" /></Field>
        <Field label={t('Carries')} optional hint={t('Servings. Default {n}', { n: VEHICLE_CAPACITY[form.type] })} error={tr(errors.maxServings)}><Input type="number" min={1} max={500} step={1} inputMode="numeric" value={form.maxServings} onChange={(e) => change({ maxServings: e.target.value })} /></Field>
        <Button type="submit" loading={pending === true}>{t('Add vehicle')}</Button>
      </form>
    </Panel>
  );
}

function PasswordForm() {
  const t = useT();
  const { changePassword } = useAuth();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (key) => ({ value: f[key], onChange: (e) => setF((v) => ({ ...v, [key]: e.target.value })) });
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (!f.current) found.current = t('Enter your current password');
    if (f.next.length < 8 || !/[A-Za-z]/.test(f.next) || !/[0-9]/.test(f.next)) found.next = t('At least 8 characters, with a letter and a number');
    else if (f.next === f.current) found.next = t('New password must be different');
    if (f.confirm !== f.next) found.confirm = t('The passwords do not match');
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    run(() => changePassword(f.current, f.next), { success: (message) => message, onDone: () => setF({ current: '', next: '', confirm: '' }), onError: (err) => { setError(err); return true; } });
  };
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">{t('Password')}</h2>
      <p className="mb-4 text-sm text-ink-soft">{t('Changing it logs you out on your other devices.')}</p>
      <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
        <FormError error={error} />
        <Field label={t('Current password')} error={errors.current}><PasswordInput autoComplete="current-password" {...bind('current')} /></Field>
        <Field label={t('New password')} error={errors.next}><PasswordInput autoComplete="new-password" {...bind('next')} /></Field>
        <Field label={t('Confirm new password')} error={errors.confirm}><PasswordInput autoComplete="new-password" {...bind('confirm')} /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">{t('Change password')}</Button>
      </form>
    </Panel>
  );
}

export default function Profile() {
  const t = useT();
  useTitle(t('Profile'));
  const { user, signOut } = useAuth();
  const sections = [
    ['account', t('Your account'), t('Name and phone'), UserRound],
    user.organisation && ['organisation', t('Organisation'), t('Address, contact and licence'), Building2],
    user.volunteerProfile && ['rider', t('Rider details'), t('Licence, hours and area'), Bike],
    user.volunteerProfile && ['vehicles', t('Vehicles'), t('Your vehicles and papers'), Car],
    user.role !== 'ADMIN' && user.role !== 'NGO' && ['documents', t('Documents'), user.role === 'VOLUNTEER' ? t('CNIC, face photo, licence') : t('Certificate and owner CNIC'), FileText],
    ['password', t('Password'), t('Change your password'), KeyRound],
  ].filter(Boolean);
  const [searchParams] = useSearchParams();
  const [section, setSection] = useState(() => searchParams.get('section') ?? 'account');
  // A link to ?section=documents (the "Documents" button in the approval banner) opens that
  // section even when the profile page is already open
  const asked = searchParams.get('section');
  useEffect(() => {
    if (asked) setSection(asked);
  }, [asked]);
  return (
    <>
      <PageHeader icon={UserRound} title={t('Profile')} description={user.organisation ? t('Your account and organisation details.') : t('Your account details.')} />
      <VerificationNotice />
      <div className="@container">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @3xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="panel min-w-0 p-2">
            <div className="mb-1 hidden items-center gap-3 p-2 @3xl:flex">
              <Avatar name={user.name} />
              <div className="min-w-0"><p className="truncate text-sm font-bold">{user.name}</p><p className="text-ink-soft truncate text-[0.78rem]">{user.email}</p></div>
            </div>
            <div role="group" aria-label={t('Profile sections')} className="flex gap-1 overflow-x-auto @3xl:flex-col">
              {sections.map(([id, label, hint, Icon]) => (
                <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}
                  className={cx('flex shrink-0 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left', section === id ? 'bg-green-soft text-green-deep' : 'hover:bg-sand')}>
                  <Icon size={18} aria-hidden />
                  <span><span className="block text-sm font-bold whitespace-nowrap">{label}</span><span className="hidden text-[0.76rem] opacity-90 @3xl:block">{hint}</span></span>
                </button>
              ))}
            </div>
          </div>
          {/* All forms stay mounted so unsaved typing survives switching sections */}
          <div className="min-w-0 max-w-3xl">
            <div hidden={section !== 'account'}><AccountForm /></div>
            {user.organisation && <div hidden={section !== 'organisation'}><OrganisationForm key={JSON.stringify(user.organisation)} /></div>}
            {user.volunteerProfile && <div hidden={section !== 'rider'}><RiderForm key={JSON.stringify(user.volunteerProfile)} /></div>}
            {user.volunteerProfile && <div hidden={section !== 'vehicles'}>{section === 'vehicles' && <VehiclesPanel />}</div>}
            {user.role !== 'ADMIN' && user.role !== 'NGO' && <div hidden={section !== 'documents'}>{section === 'documents' && <DocumentsPanel />}</div>}
            <div hidden={section !== 'password'}><PasswordForm /></div>
          </div>
        </div>
      </div>
      {user.role === 'VOLUNTEER' && <Button variant="quiet" onClick={signOut} className="mt-5 w-full md:hidden">{t('Log out')}</Button>}
    </>
  );
}
