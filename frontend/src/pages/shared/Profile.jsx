// Profile and password. Only changed fields are sent: for a donor, touching a
// licence field sends the business back to "waiting for verification".
import { useState } from 'react';
import { Bike, Building2, Car, FileText, KeyRound, UserRound } from 'lucide-react';
import { authApi, documentApi, riderApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { CITY_AUTHORITY, DOCUMENT_LABEL, DONOR_TYPE_LABEL, NGO_TYPE_LABEL, ROLE_LABEL, VEHICLE_CAPACITY, VEHICLE_CHOICES, VEHICLE_LABEL } from '../../lib/constants.js';
import { DocumentList, DocumentUploader } from '../../components/domain/Documents.jsx';
import { changedFields } from '../../lib/payloads.js';
import { Button, Checkbox, ConfirmDialog, Facts, Field, FormError, Input, PageHeader, Panel, PasswordInput, Select, Status, Textarea, cx } from '../../components/ui/index.jsx';
import { Avatar } from '../../components/ui/dashboard.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import RiderFields, { CONDUCT, isEmail, isPhone, riderErrors } from '../../components/domain/RiderFields.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';

function useSaver() {
  const { setUser } = useAuth();
  const [run, pending] = useAction();
  const [error, setError] = useState(null);
  const save = (body, success = 'Saved.') => {
    setError(null);
    return run(() => authApi.updateMe(body), { success, onDone: setUser, onError: (e) => { setError(e); return true; } });
  };
  return { save, pending, error, setError };
}

function AccountForm() {
  const { user } = useAuth();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [errors, setErrors] = useState({});
  const { save, pending, error } = useSaver();
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (name.trim().length < 2) found.name = 'Name is required';
    if (phone && !isPhone(phone)) found.phone = 'Enter a valid phone number';
    setErrors(found);
    if (Object.keys(found).length) return;
    save({ name: name.trim(), phone: phone.trim() || null });
  };
  return (
    <Panel>
      <h2 className="mb-4 text-xl font-bold">Your account</h2>
      <Facts className="mb-5" items={[['Email', user.email], ['Role', user.role === 'DONOR' ? DONOR_TYPE_LABEL[user.donorType] : ROLE_LABEL[user.role]]]} />
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError error={error} /></div>
        <Field label="Full name" error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Phone" error={errors.phone}><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">Save account</Button>
      </form>
    </Panel>
  );
}

const LICENCE_KEYS = ['licenceNumber', 'licenceAuthority', 'licenceExpiresOn', 'city'];

function orgValues(org, isNgo) {
  const base = {
    name: org.name, address: org.address, area: org.area, latitude: org.latitude, longitude: org.longitude,
    contactPhone: org.contactPhone ?? '', contactEmail: org.contactEmail ?? '',
  };
  return isNgo
    ? { ...base, ngoType: org.ngoType ?? '', beneficiaries: String(org.beneficiaries ?? ''), dailyCapacity: String(org.dailyCapacity ?? ''), serviceRadiusKm: String(org.serviceRadiusKm ?? ''), description: org.description ?? '', showInDirectory: org.showInDirectory }
    : { ...base, city: org.city ?? 'Islamabad', licenceNumber: org.licenceNumber ?? '', licenceAuthority: org.licenceAuthority ?? CITY_AUTHORITY[org.city ?? 'Islamabad'], licenceExpiresOn: org.licenceExpiresOn?.slice(0, 10) ?? '', ownerName: org.ownerName ?? '', ownerCnic: '' };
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
  const { user } = useAuth();
  const isNgo = user.role === 'NGO';
  const [f, setF] = useState(() => orgValues(user.organisation, isNgo));
  const [errors, setErrors] = useState({});
  const [confirm, setConfirm] = useState(null);
  const { save, pending, error } = useSaver();
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const bind = (key) => ({ value: f[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if ((f.name ?? '').trim().length < 2) found['organisation.name'] = 'Organisation name is required';
    if ((f.address ?? '').trim().length < 3) found['organisation.address'] = 'Address is required';
    if (!(f.area ?? '').trim()) found['organisation.area'] = 'Area is required';
    if (f.contactPhone && !isPhone(f.contactPhone)) found['organisation.contactPhone'] = 'Enter a valid phone number';
    if (f.contactEmail && !isEmail(f.contactEmail)) found['organisation.contactEmail'] = 'Enter a valid email address';
    if (isNgo) {
      if (Number(f.dailyCapacity) > Number(f.beneficiaries) * 3) found['organisation.dailyCapacity'] = `At most 3 servings per person served (${Number(f.beneficiaries) * 3})`;
      if (f.showInDirectory && !f.contactPhone && !f.contactEmail) found['organisation.contactPhone'] = 'Add a public contact phone or email to appear in the NGO directory';
    } else {
      if (f.licenceAuthority !== CITY_AUTHORITY[f.city]) found['organisation.licenceAuthority'] = `${f.city} businesses need a ${CITY_AUTHORITY[f.city]} certificate`;
      if (f.ownerCnic && !/^\d{5}-?\d{7}-?\d$/.test(f.ownerCnic.trim())) found['organisation.ownerCnic'] = 'Enter the 13-digit CNIC';
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    const changes = orgChanges(orgValues(user.organisation, isNgo), f);
    if (Object.keys(changes).length === 0) return;
    if (!isNgo && LICENCE_KEYS.some((k) => k in changes)) setConfirm(changes);
    else save({ organisation: changes }, 'Organisation saved.');
  };

  return (
    <Panel>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Organisation</h2>
        <Status value={user.organisation.verificationStatus} />
      </div>
      <form onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        <Field label="Name" error={errors['organisation.name']}><Input {...bind('name')} /></Field>
        <LocationFields values={f} set={set} errors={errors} prefix="organisation." />
        <div className="grid gap-4 sm:grid-cols-2">
          {isNgo ? (
            <>
              <Field label="Type of NGO"><Select {...bind('ngoType')} options={Object.entries(NGO_TYPE_LABEL)} /></Field>
              <Field label="People served per day"><Input type="number" min={1} {...bind('beneficiaries')} /></Field>
              <Field label="Daily capacity (servings)" error={errors['organisation.dailyCapacity']}><Input type="number" min={1} {...bind('dailyCapacity')} /></Field>
              <Field label="Service radius (km)"><Input type="number" min={0.5} max={200} step="0.5" {...bind('serviceRadiusKm')} /></Field>
              <Field label="About your work" optional className="sm:col-span-2"><Textarea {...bind('description')} maxLength={500} /></Field>
            </>
          ) : (
            <>
              <Field label="City"><Select value={f.city} onChange={(e) => set({ city: e.target.value, licenceAuthority: CITY_AUTHORITY[e.target.value] })} options={Object.keys(CITY_AUTHORITY).map((c) => [c, c])} /></Field>
              <Field label="Issuing authority" error={errors['organisation.licenceAuthority']}><Select {...bind('licenceAuthority')} options={Object.values(CITY_AUTHORITY).map((a) => [a, a])} /></Field>
              <Field label="Food licence number" optional hint="Read from your certificate if empty." error={errors['organisation.licenceNumber']}><Input {...bind('licenceNumber')} /></Field>
              <Field label="Licence expires on" optional><Input type="date" {...bind('licenceExpiresOn')} /></Field>
              <Field label="Owner's name"><Input {...bind('ownerName')} maxLength={100} /></Field>
              <Field label="Owner's CNIC" optional hint={user.organisation.ownerCnicLast4 ? `On file: ends in ${user.organisation.ownerCnicLast4}. Type a new one to change it.` : 'Only a fingerprint and the last 4 digits are kept.'} error={errors['organisation.ownerCnic']}><Input inputMode="numeric" placeholder="12345-1234567-1" {...bind('ownerCnic')} maxLength={15} /></Field>
            </>
          )}
          <Field label={isNgo ? 'Public contact phone' : 'Contact phone'} optional error={errors['organisation.contactPhone']}><Input type="tel" {...bind('contactPhone')} /></Field>
          <Field label={isNgo ? 'Public contact email' : 'Contact email'} optional error={errors['organisation.contactEmail']}><Input type="email" {...bind('contactEmail')} /></Field>
          {isNgo && <Checkbox className="sm:col-span-2" label="List us in the public NGO directory" hint="Shows name, type, area, description and public contact. Never your address. Only verified NGOs appear." checked={f.showInDirectory} onChange={(e) => set({ showInDirectory: e.target.checked })} />}
        </div>
        <Button type="submit" loading={!!pending} className="justify-self-start">Save organisation</Button>
      </form>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} title="Send the licence for checking again?" confirmLabel="Save and re-verify"
        onConfirm={() => save({ organisation: confirm }, 'Saved. An administrator will check the new licence.')}>
        Changing your food licence puts your business back to "waiting for approval". You cannot post food until an administrator verifies it.
      </ConfirmDialog>
    </Panel>
  );
}

export function riderValues(p) {
  const s = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    vehicleType: s(p.vehicleType), maxServings: s(p.maxServings), drivingLicenceNumber: s(p.drivingLicenceNumber), emergencyContactName: s(p.emergencyContactName), emergencyContactPhone: s(p.emergencyContactPhone),
    serviceArea: s(p.serviceArea), availability: s(p.availability), availableFromHour: s(p.availableFromHour), availableToHour: s(p.availableToHour), workRadiusKm: s(p.workRadiusKm),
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
  if ('availableFromHour' in changes || 'availableToHour' in changes) {
    changes.availableFromHour = now.availableFromHour === '' ? null : Number(now.availableFromHour);
    changes.availableToHour = now.availableToHour === '' ? null : Number(now.availableToHour);
  }
  return changes;
}

function RiderForm() {
  const { user } = useAuth();
  const profile = user.volunteerProfile;
  const [f, setF] = useState(() => riderValues(profile));
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState({});
  const { save, pending, error } = useSaver();
  const submit = (e) => {
    e.preventDefault();
    const found = riderErrors(f);
    setErrors(found);
    if (Object.keys(found).length) return;
    const changes = riderChanges(riderValues(profile), f);
    if (accept) changes.acceptConduct = true;
    if (Object.keys(changes).length) save({ volunteer: changes }, 'Rider details saved.');
  };
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">Rider details</h2>
      <p className="mb-5 text-sm text-ink-soft">CNIC on file ends in {profile.cnicLast4 ?? 'not given'}. It cannot be changed here.</p>
      <form onSubmit={submit} noValidate className="grid gap-6">
        <FormError error={error} />
        <Field label="Driving licence number" hint="The administrator checks it." error={errors['volunteer.drivingLicenceNumber']}><Input value={f.drivingLicenceNumber} onChange={(e) => setF((v) => ({ ...v, drivingLicenceNumber: e.target.value }))} maxLength={30} /></Field>
        <RiderFields values={f} set={(patch) => setF((v) => ({ ...v, ...patch }))} errors={errors} />
        {!profile.conductAcceptedAt && (
          <div className="rounded-lg bg-sand p-4">
            <ul className="mb-3 list-disc pl-5 text-sm">{CONDUCT.map((c) => <li key={c}>{c}</li>)}</ul>
            <Checkbox label="I accept the Food Rider code of conduct" checked={accept} onChange={(e) => setAccept(e.target.checked)} />
          </div>
        )}
        <Button type="submit" loading={!!pending} className="justify-self-start">Save rider details</Button>
      </form>
    </Panel>
  );
}

/** Uploaded documents: certificate and owner CNIC (donors), CNIC, face, licence (riders). */
function DocumentsPanel() {
  const { user } = useAuth();
  const query = useApi(() => documentApi.mine(), [], { poll: 20_000 });
  const kinds = user.role === 'VOLUNTEER' ? ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE'] : user.role === 'DONOR' ? ['FOOD_CERTIFICATE', 'OWNER_CNIC'] : [];
  const have = new Set((query.data ?? []).map((d) => d.kind));
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">Documents</h2>
      <p className="text-ink-soft mb-4 text-sm">{user.role === 'VOLUNTEER' ? 'Only administrators and the NGOs you apply to can see these. Vehicle papers are under Vehicles.' : 'Only administrators can see these. A new certificate is read automatically; an administrator checks it.'}</p>
      <div className="grid gap-4">
        {kinds.map((kind) => (
          <div key={kind} className="rounded-lg border border-line p-4">
            <p className="mb-2 font-semibold">{DOCUMENT_LABEL[kind]} {have.has(kind) ? <span className="text-green text-sm">(uploaded)</span> : <span className="text-danger text-sm">(missing)</span>}</p>
            <DocumentUploader kind={kind} label={have.has(kind) ? 'Upload a newer one' : 'Choose a file'} onDone={query.reload} />
          </div>
        ))}
      </div>
      <h3 className="mt-6 mb-2 font-bold">Uploaded</h3>
      <DocumentList documents={query.data ?? []} />
    </Panel>
  );
}

/** A rider's vehicles: add, switch (capacity follows), remove, vehicle papers (item 32). */
function VehiclesPanel() {
  const { refresh } = useAuth();
  const query = useApi(() => riderApi.vehicles(), []);
  const [form, setForm] = useState({ type: 'MOTORBIKE', registrationNumber: '', maxServings: '' });
  const [run, pending] = useAction();
  const reload = async () => { await query.reload(); await refresh(); };
  const add = (e) => {
    e.preventDefault();
    const body = { type: form.type, ...(form.registrationNumber.trim() ? { registrationNumber: form.registrationNumber.trim() } : {}), ...(form.maxServings ? { maxServings: Number(form.maxServings) } : {}) };
    run(() => riderApi.addVehicle(body), { success: 'Vehicle added.', onDone: async () => { setForm({ type: 'MOTORBIKE', registrationNumber: '', maxServings: '' }); await reload(); } });
  };
  return (
    <Panel>
      <h2 className="mb-4 text-xl font-bold">Vehicles</h2>
      <ul className="divide-line mb-6 divide-y">
        {(query.data ?? []).map((v) => (
          <li key={v.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{VEHICLE_LABEL[v.type]}{v.registrationNumber ? ` · ${v.registrationNumber}` : ''} · up to {v.maxServings} servings {v.isActive && <Status value="ACCEPTED" label="In use" />}</p>
              <span className="flex gap-2">
                {!v.isActive && <Button size="sm" variant="quiet" loading={pending === `a${v.id}`} onClick={() => run(() => riderApi.activateVehicle(v.id), { key: `a${v.id}`, success: 'You now ride with this vehicle.', onDone: reload })}>Use this one</Button>}
                {!v.isActive && <Button size="sm" variant="danger" loading={pending === `r${v.id}`} onClick={() => run(() => riderApi.removeVehicle(v.id), { key: `r${v.id}`, success: 'Vehicle removed.', onDone: reload })}>Remove</Button>}
              </span>
            </div>
            <p className="text-ink-soft text-sm">Papers: {v.documents?.length ? `${v.documents.length} uploaded` : 'not uploaded'}</p>
            <div className="mt-2"><DocumentUploader kind="VEHICLE_DOCUMENT" vehicleId={v.id} label="Registration papers" onDone={query.reload} /></div>
          </li>
        ))}
      </ul>
      <form onSubmit={add} noValidate className="grid gap-3 sm:grid-cols-4 sm:items-end">
        <Field label="Add a vehicle"><Select value={form.type} onChange={(e) => setForm((x) => ({ ...x, type: e.target.value, maxServings: '' }))} options={VEHICLE_CHOICES.map((v) => [v, VEHICLE_LABEL[v]])} /></Field>
        <Field label="Registration" optional><Input value={form.registrationNumber} onChange={(e) => setForm((x) => ({ ...x, registrationNumber: e.target.value }))} maxLength={20} /></Field>
        <Field label="Carries" optional hint={`Default ${VEHICLE_CAPACITY[form.type]}`}><Input type="number" min={1} max={500} value={form.maxServings} onChange={(e) => setForm((x) => ({ ...x, maxServings: e.target.value }))} /></Field>
        <Button type="submit" loading={pending === true}>Add vehicle</Button>
      </form>
    </Panel>
  );
}

function PasswordForm() {
  const { changePassword } = useAuth();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (key) => ({ value: f[key], onChange: (e) => setF((v) => ({ ...v, [key]: e.target.value })) });
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (!f.current) found.current = 'Enter your current password';
    if (f.next.length < 8 || !/[A-Za-z]/.test(f.next) || !/[0-9]/.test(f.next)) found.next = 'At least 8 characters, with a letter and a number';
    else if (f.next === f.current) found.next = 'New password must be different';
    if (f.confirm !== f.next) found.confirm = 'The passwords do not match';
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    run(() => changePassword(f.current, f.next), { success: (message) => message, onDone: () => setF({ current: '', next: '', confirm: '' }), onError: (err) => { setError(err); return true; } });
  };
  return (
    <Panel>
      <h2 className="mb-1 text-xl font-bold">Password</h2>
      <p className="mb-4 text-sm text-ink-soft">Changing it logs you out on your other devices.</p>
      <form onSubmit={submit} noValidate className="grid max-w-md gap-4">
        <FormError error={error} />
        <Field label="Current password" error={errors.current}><PasswordInput autoComplete="current-password" {...bind('current')} /></Field>
        <Field label="New password" error={errors.next}><PasswordInput autoComplete="new-password" {...bind('next')} /></Field>
        <Field label="Confirm new password" error={errors.confirm}><PasswordInput autoComplete="new-password" {...bind('confirm')} /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">Change password</Button>
      </form>
    </Panel>
  );
}

export default function Profile() {
  useTitle('Profile');
  const { user, signOut } = useAuth();
  const sections = [
    ['account', 'Your account', 'Name and phone', UserRound],
    user.organisation && ['organisation', 'Organisation', 'Address, contact and licence', Building2],
    user.volunteerProfile && ['rider', 'Rider details', 'Licence, hours and area', Bike],
    user.volunteerProfile && ['vehicles', 'Vehicles', 'Your vehicles and papers', Car],
    user.role !== 'ADMIN' && user.role !== 'NGO' && ['documents', 'Documents', user.role === 'VOLUNTEER' ? 'CNIC, face photo, licence' : 'Certificate and owner CNIC', FileText],
    ['password', 'Password', 'Change your password', KeyRound],
  ].filter(Boolean);
  const [section, setSection] = useState(() => new URLSearchParams(window.location.search).get('section') ?? 'account');
  return (
    <>
      <PageHeader title="Profile" description={user.organisation ? 'Your account and organisation details.' : 'Your account details.'} />
      <VerificationNotice />
      <div className="@container">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @3xl:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="panel min-w-0 p-2">
            <div className="mb-1 hidden items-center gap-3 p-2 @3xl:flex">
              <Avatar name={user.name} />
              <div className="min-w-0"><p className="truncate text-sm font-bold">{user.name}</p><p className="text-ink-soft truncate text-[0.78rem]">{user.email}</p></div>
            </div>
            <div role="group" aria-label="Profile sections" className="flex gap-1 overflow-x-auto @3xl:flex-col">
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
      {user.role === 'VOLUNTEER' && <Button variant="quiet" onClick={signOut} className="mt-5 w-full md:hidden">Log out</Button>}
    </>
  );
}
