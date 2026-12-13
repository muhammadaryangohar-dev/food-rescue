// Registration: choose a role, then that role's onboarding. The body matches
// registerSchema in backend/src/modules/access/access.schemas.js.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bike, CalendarDays, HandHeart, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { registerBody } from '../../lib/payloads.js';
import { CITY_AUTHORITY, NGO_TYPE_LABEL, cityOfArea } from '../../lib/constants.js';
import { FilePick, uploadPicked } from '../../components/domain/Documents.jsx';
import { pkDate } from '../../lib/format.js';
import { Button, Checkbox, Field, FormError, Input, Notice, PasswordInput, Select, Textarea } from '../../components/ui/index.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import RiderFields, { CONDUCT, isEmail, isPhone, riderErrors } from '../../components/domain/RiderFields.jsx';

const ROLES = [
  { id: 'RESTAURANT', icon: UtensilsCrossed, title: 'Restaurant or bakery', body: 'Plan daily cooking and donate what is left. Needs your food authority certificate.' },
  { id: 'MARQUEE_CATERER', icon: CalendarDays, title: 'Marquee or caterer', body: 'Hotels, banquet halls and caterers donating event leftovers. Needs your food authority certificate.' },
  { id: 'NGO', icon: HandHeart, title: 'NGO', body: 'Request food for the people you serve and receive deliveries.' },
  { id: 'RIDER', icon: Bike, title: 'Food Rider', body: 'Carry food from donors to NGOs. Needs your CNIC and driving licence.' },
];

const START = { city: 'Islamabad', licenceAuthority: CITY_AUTHORITY.Islamabad, showInDirectory: false, acceptConduct: false, latitude: null, longitude: null };
const CNIC = /^\d{5}-?\d{7}-?\d$/;

function validate(step, kind, f) {
  const e = {};
  if (step === 0) {
    if ((f.name ?? '').trim().length < 2) e.name = 'Name is required';
    if (!isEmail(f.email)) e.email = 'Enter a valid email address';
    const p = f.password ?? '';
    if (p.length < 8) e.password = 'Password must be at least 8 characters';
    else if (p.length > 72) e.password = 'Password is too long';
    else if (!/[A-Za-z]/.test(p)) e.password = 'Password must contain a letter';
    else if (!/[0-9]/.test(p)) e.password = 'Password must contain a number';
    if (f.confirm !== p) e.confirm = 'The passwords do not match';
    if (kind === 'RIDER' ? !isPhone(f.phone) : f.phone && !isPhone(f.phone)) e.phone = 'Enter a valid phone number';
    return e;
  }
  if (kind === 'RIDER') {
    Object.assign(e, riderErrors(f));
    if (!/^\d{5}-?\d{7}-?\d$/.test((f.cnic ?? '').trim())) e['volunteer.cnic'] = 'Enter the 13-digit CNIC, e.g. 12345-1234567-1';
    const digits = (v) => (v ?? '').replace(/\D/g, '');
    if (digits(f.phone) && digits(f.phone) === digits(f.emergencyContactPhone)) e['volunteer.emergencyContactPhone'] = "The emergency contact must be someone else's phone number";
    if (!f.acceptConduct) e['volunteer.acceptConduct'] = 'You must accept the Food Rider code of conduct';
    if ((f.drivingLicenceNumber ?? '').trim().length < 5) e['volunteer.drivingLicenceNumber'] = 'Enter your driving licence number';
    if (!f.cnicFile) e.cnicFile = 'Add a picture of your CNIC';
    if (!f.faceFile) e.faceFile = 'Add a clear photo of your face';
    return e;
  }
  if ((f.orgName ?? '').trim().length < 2) e['organisation.name'] = 'Organisation name is required';
  if ((f.address ?? '').trim().length < 3) e['organisation.address'] = 'Address is required';
  if ((f.area ?? '').trim().length < 2) e['organisation.area'] = 'Area is required';
  if (f.contactPhone && !isPhone(f.contactPhone)) e['organisation.contactPhone'] = 'Enter a valid phone number';
  if (f.contactEmail && !isEmail(f.contactEmail)) e['organisation.contactEmail'] = 'Enter a valid email address';
  if (kind === 'NGO') {
    if (!f.ngoType) e['organisation.ngoType'] = 'Choose the type of NGO';
    const people = Number(f.beneficiaries);
    const capacity = Number(f.dailyCapacity);
    if (!Number.isInteger(people) || people < 1) e['organisation.beneficiaries'] = 'Number of people served is required';
    if (!Number.isInteger(capacity) || capacity < 1) e['organisation.dailyCapacity'] = 'Daily capacity is required';
    else if (people >= 1 && capacity > people * 3) e['organisation.dailyCapacity'] = `At most 3 servings per person served (${people * 3})`;
    const radius = Number(f.serviceRadiusKm);
    if (!(radius >= 0.5 && radius <= 200)) e['organisation.serviceRadiusKm'] = 'Between 0.5 and 200 km';
    if (f.showInDirectory && !f.contactPhone && !f.contactEmail) e['organisation.contactPhone'] = 'Add a public contact phone or email to appear in the NGO directory';
  } else {
    if (f.licenceAuthority !== CITY_AUTHORITY[f.city]) e['organisation.licenceAuthority'] = `${f.city} businesses need a ${CITY_AUTHORITY[f.city]} certificate`;
    if (f.licenceExpiresOn && f.licenceExpiresOn < pkDate()) e['organisation.licenceExpiresOn'] = 'This food licence has already expired';
    if ((f.ownerName ?? '').trim().length < 2) e['organisation.ownerName'] = "Enter the owner's name";
    if (!CNIC.test((f.ownerCnic ?? '').trim())) e['organisation.ownerCnic'] = 'Enter the 13-digit CNIC, e.g. 12345-1234567-1';
    if (!f.certificateFile) e.certificateFile = 'Add your food authority certificate';
  }
  return e;
}

// Server field names that belong to the first step
const ACCOUNT_FIELDS = ['name', 'email', 'password', 'phone'];

/** The "Join us" side of the sign-in card. `active` is true while it is on show. */
export default function RegisterForm({ active }) {
  const { register } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const urlKind = ROLES.some((r) => r.id === params.get('as')) ? params.get('as') : null;
  // While the card slides to "Log in" the URL loses ?as=, so keep showing the last choice
  const lastKind = useRef(urlKind);
  if (active) lastKind.current = urlKind;
  const kind = lastKind.current;
  const Heading = active ? 'h1' : 'h2';
  const [step, setStep] = useState(0);
  const [f, setF] = useState(START);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const form = useRef(null);
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const bind = (key) => ({ value: f[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });

  useEffect(() => { setStep(0); setErrors({}); setError(null); }, [kind]);

  const focusFirstError = () => requestAnimationFrame(() => form.current?.querySelector('[aria-invalid="true"]')?.focus());

  if (!kind) {
    return (
      <div className="auth-enter">
        <Heading tabIndex={-1} className="auth-title">Join the movement</Heading>
        <p className="text-ink-soft mt-2">How will you take part? Pick one to get started. It takes a few minutes.</p>
        <ul className="mt-7 grid gap-3 sm:grid-cols-2">
          {ROLES.map(({ id, icon: Icon, title, body }) => (
            <li key={id}>
              <button type="button" onClick={() => setParams({ as: id })} className="role-tile group">
                <span className="bg-green-soft text-green group-hover:bg-green grid size-13 shrink-0 place-items-center rounded-full transition-colors group-hover:text-white" aria-hidden><Icon size={23} /></span>
                <span>
                  <span className="font-display block text-lg leading-snug font-bold">{title}</span>
                  <span className="text-ink-soft mt-1 block text-sm">{body}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="bg-sand mt-6 rounded-2xl p-4 text-[0.93rem]">Cooking at home? Households don't donate through FoodRescue, but you can contact an NGO directly from the <Link to="/ngos" className="link">NGO directory</Link>.</p>
        <p className="text-ink-soft mt-5">Already registered? <Link to="/login" className="link">Log in</Link></p>
      </div>
    );
  }

  const role = ROLES.find((r) => r.id === kind);
  const stepNames = ['Your account', kind === 'RIDER' ? 'Rider details' : 'Your organisation'];

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(step, kind, f);
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return focusFirstError();
    if (step === 0) {
      setStep(1);
      window.scrollTo({ top: 0 });
      return undefined;
    }
    setPending(true);
    try {
      await register(registerBody(kind, f));
      // Documents go up right after the account exists (they need the login token)
      try {
        await uploadPicked(kind === 'RIDER'
          ? [{ kind: 'RIDER_CNIC', file: f.cnicFile }, { kind: 'RIDER_FACE', file: f.faceFile }, { kind: 'DRIVING_LICENCE', file: f.licenceFile }]
          : kind === 'NGO' ? [] : [{ kind: 'FOOD_CERTIFICATE', file: f.certificateFile }, { kind: 'OWNER_CNIC', file: f.ownerCnicFile }]);
      } catch (uploadError) {
        toast.error(`Account created, but a document did not upload: ${uploadError.message} Upload it again from your profile.`);
      }
      toast.success(kind === 'RIDER'
        ? 'Account created. An administrator checks your details first (usually within 24 hours); then apply to up to 3 NGOs.'
        : kind === 'NGO' ? 'Account created. An administrator will verify your organisation.' : 'Account created. Your certificate is being read; an administrator checks it and approves you.');
    } catch (err) {
      setPending(false);
      setError(err);
      const server = { ...err.fieldErrors };
      // The server reports the email conflict as a 409 without field details
      if (err.status === 409 && /email/i.test(err.message)) server.email = err.message;
      setErrors(server);
      if (Object.keys(server).some((k) => ACCOUNT_FIELDS.includes(k))) setStep(0);
      focusFirstError();
    }
    return undefined;
  };

  return (
    <div key={kind} className="auth-enter">
      <button type="button" onClick={() => setParams({})} className="mb-5 inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"><ArrowLeft size={15} aria-hidden />Choose a different role</button>
      <div className="mb-6 flex items-center gap-4">
        <span className="bg-green grid size-13 shrink-0 place-items-center rounded-full text-white" aria-hidden><role.icon size={23} /></span>
        <div>
          <Heading tabIndex={-1} className="auth-title !text-[1.75rem]">{role.title}</Heading>
          <p className="text-ink-soft text-sm">{role.body}</p>
        </div>
      </div>
      <ol className="mb-7 grid grid-cols-2 gap-2" aria-label="Registration steps">
        {stepNames.map((name, i) => (
          <li key={name} aria-current={i === step ? 'step' : undefined} className={`border-t-4 pt-2 text-sm font-semibold ${i <= step ? 'border-green' : 'border-sand-deep text-ink-soft'}`}>Step {i + 1}: {name}</li>
        ))}
      </ol>
      <form ref={form} onSubmit={submit} noValidate className="grid gap-7">
        <FormError error={error} />

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your full name" error={errors.name} className="sm:col-span-2"><Input autoComplete="name" {...bind('name')} maxLength={100} /></Field>
            <Field label="Email" error={errors.email}><Input type="email" autoComplete="email" {...bind('email')} /></Field>
            <Field label="Your phone" optional={kind !== 'RIDER'} error={errors.phone}><Input type="tel" autoComplete="tel" placeholder="0300-1234567" {...bind('phone')} /></Field>
            <Field label="Password" hint="At least 8 characters, with a letter and a number." error={errors.password}><PasswordInput autoComplete="new-password" {...bind('password')} /></Field>
            <Field label="Confirm password" error={errors.confirm}><PasswordInput autoComplete="new-password" {...bind('confirm')} /></Field>
          </div>
        )}

        {step === 1 && kind === 'RIDER' && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="CNIC number" hint="Only a secure fingerprint and the last 4 digits are stored. One CNIC, one account." error={errors['volunteer.cnic']}>
                <Input inputMode="numeric" placeholder="12345-1234567-1" autoComplete="off" {...bind('cnic')} maxLength={15} />
              </Field>
              <Field label="Driving licence number" error={errors['volunteer.drivingLicenceNumber']}><Input autoComplete="off" {...bind('drivingLicenceNumber')} maxLength={30} /></Field>
              <FilePick label="Picture of your CNIC" file={f.cnicFile} onPick={(cnicFile) => set({ cnicFile })} error={errors.cnicFile} />
              <FilePick label="Photo of your face" hint="Your NGO compares it with you in person." file={f.faceFile} onPick={(faceFile) => set({ faceFile })} error={errors.faceFile} />
              <FilePick label="Picture of your driving licence" optional file={f.licenceFile} onPick={(licenceFile) => set({ licenceFile })} />
              <Field label="Vehicle registration number" optional error={errors['volunteer.vehicleRegistration']}><Input {...bind('vehicleRegistration')} maxLength={20} placeholder="e.g. LEB-1234" /></Field>
            </div>
            <Notice tone="sand">An administrator checks your CNIC, name, licence and vehicle papers first. Then you apply to up to 3 NGOs; one approval is enough to start, and that NGO is responsible for you.</Notice>
            <RiderFields values={f} set={set} errors={errors} />
            <div className="rounded-lg bg-sand p-5">
              <h2 className="text-lg font-bold">Food Rider code of conduct</h2>
              <ul className="my-3 list-disc space-y-1 pl-5 text-[0.93rem]">{CONDUCT.map((line) => <li key={line}>{line}</li>)}</ul>
              <Checkbox label="I accept the code of conduct" checked={f.acceptConduct} onChange={(e) => set({ acceptConduct: e.target.checked })} error={errors['volunteer.acceptConduct']} />
            </div>
          </>
        )}

        {step === 1 && kind !== 'RIDER' && (
          <>
            <div className="grid gap-4">
              <Field label={kind === 'NGO' ? 'NGO name' : 'Business name'} error={errors['organisation.name']}><Input autoComplete="organization" {...bind('orgName')} maxLength={150} /></Field>
              <LocationFields values={f} set={(patch) => set(patch.area !== undefined && kind !== 'NGO' ? { ...patch, city: cityOfArea(patch.area), licenceAuthority: CITY_AUTHORITY[cityOfArea(patch.area)] } : patch)} errors={errors} prefix="organisation." />
            </div>

            {kind !== 'NGO' && (
              <>
                <fieldset className="grid gap-4 sm:grid-cols-2">
                  <legend className="font-display mb-3 text-xl font-bold">Food authority certificate</legend>
                  <Field label="City" error={errors['organisation.city']}>
                    <Select value={f.city} onChange={(e) => set({ city: e.target.value, licenceAuthority: CITY_AUTHORITY[e.target.value] })} options={Object.keys(CITY_AUTHORITY).map((c) => [c, c])} />
                  </Field>
                  <Field label="Issuing authority" hint="Islamabad: Islamabad Food Authority. Rawalpindi: Punjab Food Authority." error={errors['organisation.licenceAuthority']}>
                    <Select {...bind('licenceAuthority')} options={Object.values(CITY_AUTHORITY).map((a) => [a, a])} />
                  </Field>
                  <FilePick label="Certificate" hint="A clear photo or scan. We read the licence number and expiry date from it." file={f.certificateFile} onPick={(certificateFile) => set({ certificateFile })} error={errors.certificateFile} />
                  <Field label="Licence number" optional hint="Read from the certificate if you leave it empty." error={errors['organisation.licenceNumber']}><Input {...bind('licenceNumber')} maxLength={50} /></Field>
                  <Field label="Expires on" optional error={errors['organisation.licenceExpiresOn']}><Input type="date" min={pkDate()} {...bind('licenceExpiresOn')} /></Field>
                </fieldset>
                <fieldset className="grid gap-4 sm:grid-cols-2">
                  <legend className="font-display mb-3 text-xl font-bold">Owner</legend>
                  <Field label="Owner's full name" error={errors['organisation.ownerName']}><Input {...bind('ownerName')} maxLength={100} /></Field>
                  <Field label="Owner's CNIC" hint="Only a secure fingerprint and the last 4 digits are stored." error={errors['organisation.ownerCnic']}><Input inputMode="numeric" placeholder="12345-1234567-1" autoComplete="off" {...bind('ownerCnic')} maxLength={15} /></Field>
                  <FilePick label="Picture of the owner's CNIC" optional file={f.ownerCnicFile} onPick={(ownerCnicFile) => set({ ownerCnicFile })} />
                </fieldset>
              </>
            )}

            {kind === 'NGO' && (
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="font-display mb-3 text-xl font-bold">Who you serve</legend>
                <Field label="Type of NGO" error={errors['organisation.ngoType']}><Select {...bind('ngoType')} placeholder="Choose one" options={Object.entries(NGO_TYPE_LABEL)} /></Field>
                <Field label="People served per day" error={errors['organisation.beneficiaries']}><Input type="number" min={1} inputMode="numeric" {...bind('beneficiaries')} /></Field>
                <Field label="Daily capacity (servings)" hint="At most 3 per person served." error={errors['organisation.dailyCapacity']}><Input type="number" min={1} inputMode="numeric" {...bind('dailyCapacity')} /></Field>
                <Field label="Service radius (km)" hint="How far away food can come from." error={errors['organisation.serviceRadiusKm']}><Input type="number" min={0.5} max={200} step="0.5" {...bind('serviceRadiusKm')} /></Field>
                <Field label="About your work" optional className="sm:col-span-2" error={errors['organisation.description']}><Textarea {...bind('description')} maxLength={500} /></Field>
              </fieldset>
            )}

            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="font-display mb-3 text-xl font-bold">{kind === 'NGO' ? 'Public contact' : 'Business contact'}</legend>
              <Field label="Contact phone" optional error={errors['organisation.contactPhone']}><Input type="tel" {...bind('contactPhone')} /></Field>
              <Field label="Contact email" optional error={errors['organisation.contactEmail']}><Input type="email" {...bind('contactEmail')} /></Field>
              {kind === 'NGO' && (
                <Checkbox className="sm:col-span-2" label="List us in the public NGO directory" hint="Households will see your name, type, area, description and this public contact. Never your address." checked={f.showInDirectory} onChange={(e) => set({ showInDirectory: e.target.checked })} />
              )}
            </fieldset>
          </>
        )}

        <div className="flex flex-wrap gap-3">
          {step === 1 && <Button variant="quiet" size="lg" onClick={() => setStep(0)}>Back</Button>}
          <Button type="submit" size="lg" loading={pending} className="flex-1">{step === 0 ? 'Continue' : 'Create account'}</Button>
        </div>
      </form>
    </div>
  );
}
