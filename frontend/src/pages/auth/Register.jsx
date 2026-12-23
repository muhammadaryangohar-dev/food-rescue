// Registration: choose a role, then that role's onboarding. The body matches
// registerSchema in backend/src/modules/access/access.schemas.js.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Bike, CalendarDays, Check, HandHeart, Home, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { registerBody } from '../../lib/payloads.js';
import { CITY_AUTHORITY, NGO_TYPE_LABEL, cityOfArea } from '../../lib/constants.js';
import { FilePick, uploadPicked } from '../../components/domain/Documents.jsx';
import { riderApi } from '../../api/index.js';
import { pkDate } from '../../lib/format.js';
import { Button, Checkbox, Field, FormError, Input, Notice, PasswordInput, Select, Textarea, cx } from '../../components/ui/index.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import RiderFields, { CONDUCT, isEmail, isPhone, riderErrors } from '../../components/domain/RiderFields.jsx';
import { MESSAGES, isDrivingLicence, isMobile, isOrgName, isPersonName, samePhone } from '../../lib/validate.js';

const ROLES = [
  { id: 'RESTAURANT', icon: UtensilsCrossed, title: 'Restaurant or bakery', body: 'Plan daily cooking and donate what is left. Needs your food authority certificate.' },
  { id: 'MARQUEE_CATERER', icon: CalendarDays, title: 'Marquee or caterer', body: 'Hotels, banquet halls and caterers donating event leftovers. Needs your food authority certificate.' },
  { id: 'NGO', icon: HandHeart, title: 'NGO', body: 'Request food for the people you serve and receive deliveries.' },
  { id: 'RIDER', icon: Bike, title: 'Food Rider', body: 'Carry food from donors to NGOs. Needs your CNIC and driving licence.' },
];

const START = { city: 'Islamabad', licenceAuthority: CITY_AUTHORITY.Islamabad, showInDirectory: false, acceptConduct: false, latitude: null, longitude: null };
const CNIC = /^\d{5}-?\d{7}-?\d$/;

// English with {slots} filled in: the default when no translator is passed
const plain = (text, vars) => (vars ? Object.entries(vars).reduce((out, [k, v]) => out.replaceAll(`{${k}}`, String(v)), text) : text);

function validate(step, kind, f, t = plain) {
  const e = {};
  if (step === 0) {
    if ((f.name ?? '').trim().length < 2) e.name = t('Name is required');
    else if (!isPersonName(f.name)) e.name = t(MESSAGES.personName);
    if (!isEmail(f.email)) e.email = t('Enter a valid email address');
    const p = f.password ?? '';
    if (p.length < 8) e.password = t('Password must be at least 8 characters');
    else if (p.length > 72) e.password = t('Password is too long');
    else if (!/[A-Za-z]/.test(p)) e.password = t('Password must contain a letter');
    else if (!/[0-9]/.test(p)) e.password = t('Password must contain a number');
    if (f.confirm !== p) e.confirm = t('The passwords do not match');
    if (kind === 'RIDER' && !isMobile(f.phone)) e.phone = `${t('Food Riders need a mobile number.')} ${t(MESSAGES.mobile)}`;
    else if (kind !== 'RIDER' && f.phone && !isPhone(f.phone)) e.phone = t(MESSAGES.phone);
    return e;
  }
  if (kind === 'RIDER') {
    Object.assign(e, riderErrors(f, t));
    if (!/^\d{5}-?\d{7}-?\d$/.test((f.cnic ?? '').trim())) e['volunteer.cnic'] = t('Enter the 13-digit CNIC, e.g. 12345-1234567-1');
    if (samePhone(f.phone, f.emergencyContactPhone)) e['volunteer.emergencyContactPhone'] = t("The emergency contact must be someone else's phone number");
    if ((f.emergencyContactName ?? '').trim().toLowerCase() === (f.name ?? '').trim().toLowerCase()) e['volunteer.emergencyContactName'] = t('The emergency contact must be another person');
    if (!f.acceptConduct) e['volunteer.acceptConduct'] = t('You must accept the Food Rider code of conduct');
    if (!(f.drivingLicenceNumber ?? '').trim()) e['volunteer.drivingLicenceNumber'] = t('Enter your driving licence number');
    else if (!isDrivingLicence(f.drivingLicenceNumber)) e['volunteer.drivingLicenceNumber'] = t(MESSAGES.drivingLicence);
    if (!f.licenceFile) e.licenceFile = t('Add a picture of your driving licence');
    if (!f.cnicFile) e.cnicFile = t('Add a picture of your CNIC');
    if (!f.faceFile) e.faceFile = t('Add a clear photo of your face');
    if (!f.vehicleFile) e.vehicleFile = t('Add a picture of your vehicle papers (registration book)');
    return e;
  }
  if ((f.orgName ?? '').trim().length < 2) e['organisation.name'] = t('Organisation name is required');
  else if (!isOrgName(f.orgName)) e['organisation.name'] = t(MESSAGES.orgName);
  if ((f.address ?? '').trim().length < 3) e['organisation.address'] = t('Address is required');
  if ((f.area ?? '').trim().length < 2) e['organisation.area'] = t('Area is required');
  if (f.contactPhone && !isPhone(f.contactPhone)) e['organisation.contactPhone'] = t(MESSAGES.phone);
  if (f.contactEmail && !isEmail(f.contactEmail)) e['organisation.contactEmail'] = t('Enter a valid email address');
  if (kind === 'NGO') {
    if (!f.ngoType) e['organisation.ngoType'] = t('Choose the type of NGO');
    const people = Number(f.beneficiaries);
    const capacity = Number(f.dailyCapacity);
    if (!Number.isInteger(people) || people < 1) e['organisation.beneficiaries'] = t('Number of people served is required');
    if (!Number.isInteger(capacity) || capacity < 1) e['organisation.dailyCapacity'] = t('Daily capacity is required');
    else if (people >= 1 && capacity > people * 3) e['organisation.dailyCapacity'] = t('At most 3 servings per person served ({n})', { n: people * 3 });
    const radius = Number(f.serviceRadiusKm);
    if (!(radius >= 0.5 && radius <= 200)) e['organisation.serviceRadiusKm'] = t('Between 0.5 and 200 km');
    if (f.showInDirectory && !f.contactPhone && !f.contactEmail) e['organisation.contactPhone'] = t('Add a public contact phone or email to appear in the NGO directory');
  } else {
    if (f.licenceAuthority !== CITY_AUTHORITY[f.city]) e['organisation.licenceAuthority'] = t('{city} businesses need a {authority} certificate', { city: t(f.city), authority: t(CITY_AUTHORITY[f.city]) });
    if (f.licenceExpiresOn && f.licenceExpiresOn < pkDate()) e['organisation.licenceExpiresOn'] = t('This food licence has already expired');
    if ((f.ownerName ?? '').trim().length < 2) e['organisation.ownerName'] = t("Enter the owner's name");
    else if (!isPersonName(f.ownerName)) e['organisation.ownerName'] = t("Owner's name: {problem}", { problem: t(MESSAGES.personName).toLowerCase() });
    if (f.licenceNumber && f.licenceNumber.trim().length < 3) e['organisation.licenceNumber'] = t('The licence number is too short');
    if (!CNIC.test((f.ownerCnic ?? '').trim())) e['organisation.ownerCnic'] = t('Enter the 13-digit CNIC, e.g. 12345-1234567-1');
    if (!f.certificateFile) e.certificateFile = t('Add your food authority certificate');
  }
  return e;
}

// Server field names that belong to the first step
const ACCOUNT_FIELDS = ['name', 'email', 'password', 'phone'];

/** The "Join us" side of the sign-in card. `active` is true while it is on show. */
export default function RegisterForm({ active }) {
  const t = useT();
  const tr = (message) => message && t(message);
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
        <Heading tabIndex={-1} className="auth-title">{t('Join the movement')}</Heading>
        <p className="text-ink-soft mt-2">{t('How will you take part? Pick one to get started. It takes a few minutes.')}</p>
        <ul className="stagger mt-5 grid gap-2.5 sm:grid-cols-2">
          {ROLES.map(({ id, icon: Icon, title, body }, i) => (
            <li key={id}>
              <button type="button" onClick={() => setParams({ as: id })} className="role-tile group">
                <ArrowUpRight size={18} className="role-arrow" aria-hidden />
                <span className="icon-chip role-icon !size-11 !rounded-xl" data-tone={i % 2 ? 'clay' : 'green'} aria-hidden><Icon size={21} /></span>
                <span className="pr-4">
                  <span className="font-display block text-base leading-snug font-bold">{t(title)}</span>
                  <span className="text-ink-soft mt-0.5 block text-[0.82rem] leading-snug">{t(body)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="bg-sand mt-4 flex gap-3 rounded-2xl p-3.5 text-[0.88rem]">
          <Home size={18} className="text-green mt-0.5 shrink-0" aria-hidden />
          <span>{t("Cooking at home? Households don't donate through FoodRescue, but you can contact an NGO directly from the")} <Link to="/ngos" className="link">{t('NGO directory')}</Link>.</span>
        </p>
        <p className="text-ink-soft mt-4">{t('Already registered?')} <Link to="/login" className="link">{t('Log in')}</Link></p>
      </div>
    );
  }

  const role = ROLES.find((r) => r.id === kind);
  const stepNames = [t('Your account'), kind === 'RIDER' ? t('Rider details') : t('Your organisation')];

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(step, kind, f, t);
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
        // The vehicle from the form was created with the account: its papers are attached to it
        const vehicleId = kind === 'RIDER' ? (await riderApi.vehicles()).find((v) => v.isActive)?.id : undefined;
        await uploadPicked(kind === 'RIDER'
          ? [{ kind: 'RIDER_CNIC', file: f.cnicFile }, { kind: 'RIDER_FACE', file: f.faceFile }, { kind: 'DRIVING_LICENCE', file: f.licenceFile }, { kind: 'VEHICLE_DOCUMENT', file: f.vehicleFile, vehicleId }]
          : kind === 'NGO' ? [] : [{ kind: 'FOOD_CERTIFICATE', file: f.certificateFile }, { kind: 'OWNER_CNIC', file: f.ownerCnicFile }]);
      } catch (uploadError) {
        toast.error(t('Account created, but a document did not upload: {problem} Upload it again from your profile.', { problem: uploadError.message }));
      }
      toast.success(kind === 'RIDER'
        ? t('Account created. An administrator checks your details first (usually within 24 hours); then apply to up to 3 NGOs.')
        : kind === 'NGO' ? t('Account created. An administrator will verify your organisation.') : t('Account created. Your certificate is being read; an administrator checks it and approves you.'));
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
      <button type="button" onClick={() => setParams({})} className="mb-5 inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"><ArrowLeft size={15} aria-hidden />{t('Choose a different role')}</button>
      <div className="mb-6 flex items-center gap-4">
        <span className="icon-chip !size-14 !rounded-2xl" data-tone="green" aria-hidden><role.icon size={25} /></span>
        <div className="min-w-0">
          <Heading tabIndex={-1} className="auth-title !text-[1.75rem]">{t(role.title)}</Heading>
          <p className="text-ink-soft text-sm">{t(role.body)}</p>
        </div>
      </div>
      <ol className="reg-steps mb-7" aria-label={t('Registration steps')}>
        {stepNames.map((name, i) => (
          <li key={name} aria-current={i === step ? 'step' : undefined} className={cx('reg-step', i === step && 'is-current', i < step && 'is-done')}>
            <span className="reg-dot" aria-hidden>{i < step ? <Check size={15} strokeWidth={3} /> : i + 1}</span>
            <span className="sr-only">{t('Step {n}: {name}', { n: i + 1, name })}</span>
            <span className="truncate" aria-hidden>{name}</span>
            {i === 0 && <span className="reg-line" aria-hidden><span /></span>}
          </li>
        ))}
      </ol>
      <form ref={form} onSubmit={submit} noValidate className="reg-form grid gap-5">
        <FormError error={error} />

        {step === 0 && (
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="font-display text-xl font-bold">{t('Your account')}</legend>
            <Field label={t('Your full name')} error={tr(errors.name)} className="sm:col-span-2"><Input autoComplete="name" {...bind('name')} maxLength={100} /></Field>
            <Field label={t('Email')} error={tr(errors.email)}><Input type="email" autoComplete="email" {...bind('email')} maxLength={254} /></Field>
            <Field label={t('Your phone')} optional={kind !== 'RIDER'} error={tr(errors.phone)}><Input type="tel" autoComplete="tel" placeholder="0300-1234567" {...bind('phone')} maxLength={16} /></Field>
            <Field label={t('Password')} hint={t('At least 8 characters, with a letter and a number.')} error={tr(errors.password)}><PasswordInput autoComplete="new-password" {...bind('password')} /></Field>
            <Field label={t('Confirm password')} error={tr(errors.confirm)}><PasswordInput autoComplete="new-password" {...bind('confirm')} /></Field>
          </fieldset>
        )}

        {step === 1 && kind === 'RIDER' && (
          <>
            <Notice tone="sand">{t('An administrator checks your CNIC, name, licence and vehicle papers first. Then you apply to up to 3 NGOs; one approval is enough to start, and that NGO is responsible for you.')}</Notice>
            {/* The same fields and uploads as before, grouped: who you are, your licence, your vehicle's papers */}
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="font-display text-xl font-bold">{t('Identity')}</legend>
              <Field label={t('CNIC number')} hint={t('Stored encrypted. Only the administrator and the NGOs you apply to can see it. One CNIC, one account.')} error={tr(errors['volunteer.cnic'])} className="sm:col-span-2">
                <Input inputMode="numeric" placeholder="12345-1234567-1" autoComplete="off" {...bind('cnic')} maxLength={15} />
              </Field>
              <FilePick label={t('Picture of your CNIC')} file={f.cnicFile} onPick={(cnicFile) => set({ cnicFile })} error={errors.cnicFile} />
              <FilePick label={t('Photo of your face')} hint={t('Your NGO compares it with you in person.')} file={f.faceFile} onPick={(faceFile) => set({ faceFile })} error={errors.faceFile} />
            </fieldset>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="font-display text-xl font-bold">{t('Driving licence')}</legend>
              <Field label={t('Driving licence number')} hint={t('As printed on your licence, e.g. ISB-123456 or 35202-1234567-1.')} error={tr(errors['volunteer.drivingLicenceNumber'])}><Input autoComplete="off" {...bind('drivingLicenceNumber')} maxLength={20} /></Field>
              <FilePick label={t('Picture of your driving licence')} file={f.licenceFile} onPick={(licenceFile) => set({ licenceFile })} error={errors.licenceFile} />
            </fieldset>
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="font-display text-xl font-bold">{t('Vehicle papers')}</legend>
              <FilePick label={t('Vehicle papers (registration book)')} hint={t('For the vehicle you choose below. More vehicles can be added later in your profile.')} file={f.vehicleFile} onPick={(vehicleFile) => set({ vehicleFile })} error={errors.vehicleFile} />
              <Field label={t('Vehicle registration number')} optional hint={t('As printed on your vehicle papers, e.g. LEB-1234.')} error={tr(errors['volunteer.vehicleRegistration'])}><Input {...bind('vehicleRegistration')} maxLength={20} placeholder={t('e.g. LEB-1234')} /></Field>
            </fieldset>
            <RiderFields values={f} set={set} errors={errors} />
            <div className="border-clay/40 bg-clay-soft/50 rounded-[var(--radius-lg)] border p-5">
              <h2 className="flex items-center gap-2.5 text-lg font-bold"><ShieldCheck size={20} className="text-clay-ink shrink-0" aria-hidden />{t('Food Rider code of conduct')}</h2>
              <ul className="my-4 space-y-2 text-[0.93rem]">{CONDUCT.map((line) => <li key={line} className="flex gap-2.5"><Check size={16} className="text-green mt-0.5 shrink-0" aria-hidden />{t(line)}</li>)}</ul>
              <Checkbox label={t('I accept the code of conduct')} checked={f.acceptConduct} onChange={(e) => set({ acceptConduct: e.target.checked })} error={tr(errors['volunteer.acceptConduct'])} />
            </div>
          </>
        )}

        {step === 1 && kind !== 'RIDER' && (
          <>
            <fieldset className="grid gap-4">
              <legend className="font-display text-xl font-bold">{kind === 'NGO' ? t('Your NGO') : t('Your business')}</legend>
              <Field label={kind === 'NGO' ? t('NGO name') : t('Business name')} error={tr(errors['organisation.name'])}><Input autoComplete="organization" {...bind('orgName')} maxLength={150} /></Field>
              <LocationFields values={f} set={(patch) => set(patch.area !== undefined && kind !== 'NGO' ? { ...patch, city: cityOfArea(patch.area), licenceAuthority: CITY_AUTHORITY[cityOfArea(patch.area)] } : patch)} errors={errors} prefix="organisation." />
            </fieldset>

            {kind !== 'NGO' && (
              <>
                <fieldset className="grid gap-4 sm:grid-cols-2">
                  <legend className="font-display mb-3 text-xl font-bold">{t('Food authority certificate')}</legend>
                  <Field label={t('City')} error={tr(errors['organisation.city'])}>
                    <Select value={f.city} onChange={(e) => set({ city: e.target.value, licenceAuthority: CITY_AUTHORITY[e.target.value] })} options={Object.keys(CITY_AUTHORITY).map((c) => [c, t(c)])} />
                  </Field>
                  <Field label={t('Issuing authority')} hint={t('Islamabad: Islamabad Food Authority. Rawalpindi: Punjab Food Authority.')} error={tr(errors['organisation.licenceAuthority'])}>
                    <Select {...bind('licenceAuthority')} options={Object.values(CITY_AUTHORITY).map((a) => [a, t(a)])} />
                  </Field>
                  <FilePick label={t('Certificate')} hint={t('A clear photo or scan. We read the licence number and expiry date from it.')} file={f.certificateFile} onPick={(certificateFile) => set({ certificateFile })} error={errors.certificateFile} />
                  <Field label={t('Licence number')} optional hint={t('Read from the certificate if you leave it empty.')} error={tr(errors['organisation.licenceNumber'])}><Input {...bind('licenceNumber')} maxLength={50} /></Field>
                  <Field label={t('Expires on')} optional error={tr(errors['organisation.licenceExpiresOn'])}><Input type="date" min={pkDate()} {...bind('licenceExpiresOn')} /></Field>
                </fieldset>
                <fieldset className="grid gap-4 sm:grid-cols-2">
                  <legend className="font-display mb-3 text-xl font-bold">{t('Owner')}</legend>
                  <Field label={t("Owner's full name")} error={tr(errors['organisation.ownerName'])}><Input {...bind('ownerName')} maxLength={100} /></Field>
                  <Field label={t("Owner's CNIC")} hint={t('Stored encrypted. Only the administrator can see it.')} error={tr(errors['organisation.ownerCnic'])}><Input inputMode="numeric" placeholder="12345-1234567-1" autoComplete="off" {...bind('ownerCnic')} maxLength={15} /></Field>
                  <FilePick label={t("Picture of the owner's CNIC")} optional file={f.ownerCnicFile} onPick={(ownerCnicFile) => set({ ownerCnicFile })} />
                </fieldset>
              </>
            )}

            {kind === 'NGO' && (
              <fieldset className="grid gap-4 sm:grid-cols-2">
                <legend className="font-display mb-3 text-xl font-bold">{t('Who you serve')}</legend>
                <Field label={t('Type of NGO')} error={tr(errors['organisation.ngoType'])}><Select {...bind('ngoType')} placeholder={t('Choose one')} options={Object.entries(NGO_TYPE_LABEL).map(([k, v]) => [k, t(v)])} /></Field>
                <Field label={t('People served per day')} error={tr(errors['organisation.beneficiaries'])}><Input type="number" min={1} max={100000} step={1} inputMode="numeric" {...bind('beneficiaries')} /></Field>
                <Field label={t('Daily capacity (servings)')} hint={t('At most 3 per person served.')} error={tr(errors['organisation.dailyCapacity'])}><Input type="number" min={1} max={100000} step={1} inputMode="numeric" {...bind('dailyCapacity')} /></Field>
                <Field label={t('Service radius (km)')} hint={t('How far away food can come from.')} error={tr(errors['organisation.serviceRadiusKm'])}><Input type="number" min={0.5} max={200} step="0.5" {...bind('serviceRadiusKm')} /></Field>
                <Field label={t('About your work')} optional className="sm:col-span-2" error={tr(errors['organisation.description'])}><Textarea {...bind('description')} maxLength={500} /></Field>
              </fieldset>
            )}

            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="font-display mb-3 text-xl font-bold">{kind === 'NGO' ? t('Public contact') : t('Business contact')}</legend>
              <Field label={t('Contact phone')} optional error={tr(errors['organisation.contactPhone'])}><Input type="tel" {...bind('contactPhone')} maxLength={16} /></Field>
              <Field label={t('Contact email')} optional error={tr(errors['organisation.contactEmail'])}><Input type="email" {...bind('contactEmail')} maxLength={254} /></Field>
              {kind === 'NGO' && (
                <Checkbox className="sm:col-span-2" label={t('List us in the public NGO directory')} hint={t('Households will see your name, type, area, description and this public contact. Never your address.')} checked={f.showInDirectory} onChange={(e) => set({ showInDirectory: e.target.checked })} />
              )}
            </fieldset>
          </>
        )}

        <div className="flex flex-wrap gap-3 pt-1">
          {step === 1 && <Button variant="quiet" size="lg" onClick={() => setStep(0)}><ArrowLeft size={17} aria-hidden />{t('Back')}</Button>}
          <Button type="submit" size="lg" loading={pending} className="flex-1">{step === 0 ? t('Continue') : t('Create account')}</Button>
        </div>
      </form>
    </div>
  );
}
