// Food Rider details, shared by sign-up and the rider's profile.
import { VEHICLE_CAPACITY, VEHICLE_CHOICES, VEHICLE_LABEL } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { hourLabel } from '../../lib/format.js';
import { Field, Input, Select } from '../ui/index.jsx';
import { AreaInput, useAreas } from './LocationFields.jsx';
import { MESSAGES, isDrivingLicence, isEmail as emailOk, isMobile, isPersonName, isPkPhone, isVehicleRegistration, isWhole } from '../../lib/validate.js';

const HOURS = Array.from({ length: 24 }, (_, h) => [String(h), hourLabel(h)]);

export default function RiderFields({ values, set, errors = {}, prefix = 'volunteer.' }) {
  const t = useT();
  const areas = useAreas();
  const bind = (key) => ({ value: values[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });
  // Messages are English keys (client checks or server text); t() shows the Urdu when known
  const err = (key) => { const message = errors[`${prefix}${key}`] ?? errors[key]; return message && t(message); };
  return (
    <>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">{t('Your vehicle')}</legend>
        <Field label={t('Vehicle')} error={err('vehicleType')}>
          <Select {...bind('vehicleType')} onChange={(e) => set({ vehicleType: e.target.value, maxServings: String(VEHICLE_CAPACITY[e.target.value] ?? '') })} placeholder={t('Choose one')} options={VEHICLE_CHOICES.map((v) => [v, t(VEHICLE_LABEL[v])])} />
        </Field>
        <Field label={t('Most servings you can carry')} hint={t('Tasks bigger than this are marked and cannot be claimed.')} error={err('maxServings')}>
          <Input type="number" min={1} max={500} inputMode="numeric" {...bind('maxServings')} />
        </Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">{t('Emergency contact')}</legend>
        <Field label={t("Contact's name")} error={err('emergencyContactName')}><Input {...bind('emergencyContactName')} maxLength={100} /></Field>
        <Field label={t("Contact's phone")} hint={t("Someone else's mobile number, not yours, e.g. 0300-1234567.")} error={err('emergencyContactPhone')}><Input type="tel" {...bind('emergencyContactPhone')} maxLength={16} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">{t('When and where you ride')}</legend>
        <Field label={t('Your area')} optional error={err('serviceArea')}><AreaInput areas={areas} value={values.serviceArea} onChange={(serviceArea) => set({ serviceArea })} /></Field>
        <Field label={t('Work radius in km')} optional hint={t('1 to 50. Default 10.')} error={err('workRadiusKm')}><Input type="number" min={1} max={50} {...bind('workRadiusKm')} /></Field>
        <Field label={t('Available from')} optional hint={t('Pakistan time. Leave both empty for any time.')} error={err('availableFromHour')}><Select {...bind('availableFromHour')} placeholder={t('Any time')} options={HOURS} /></Field>
        <Field label={t('Available until')} optional error={err('availableToHour')}><Select {...bind('availableToHour')} placeholder={t('Any time')} options={HOURS} /></Field>
        <Field label={t('Availability note')} optional error={err('availability')} className="sm:col-span-2"><Input {...bind('availability')} placeholder={t('e.g. Evenings and weekends')} maxLength={200} /></Field>
      </fieldset>
    </>
  );
}

export const CONDUCT = [
  'I collect and deliver on time, or release the task early so someone else can take it.',
  'I keep food covered, clean and upright, and go straight to the NGO.',
  'I only ask for a pickup or delivery code when I am there in person.',
  'I am polite at every handover and I never sell or keep donated food.',
];

// English with {slots} filled in: the default when no translator is passed
const plain = (text, vars) => (vars ? Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text) : text);

/** Client-side checks that mirror the server's rider rules. */
export function riderErrors(f, t = plain) {
  const e = {};
  if (!f.vehicleType) e['volunteer.vehicleType'] = t('Choose a vehicle');
  if (f.maxServings && !isWhole(f.maxServings, 1, 500)) e['volunteer.maxServings'] = t('A whole number from 1 to 500');
  if (!(f.emergencyContactName ?? '').trim()) e['volunteer.emergencyContactName'] = t('Emergency contact name is required');
  else if (!isPersonName(f.emergencyContactName)) e['volunteer.emergencyContactName'] = t('Emergency contact name: {problem}', { problem: t(MESSAGES.personName).toLowerCase() });
  if (!(f.emergencyContactPhone ?? '').trim()) e['volunteer.emergencyContactPhone'] = t('Emergency contact phone is required');
  else if (!isMobile(f.emergencyContactPhone)) e['volunteer.emergencyContactPhone'] = t(MESSAGES.mobile);
  if (f.drivingLicenceNumber && !isDrivingLicence(f.drivingLicenceNumber)) e['volunteer.drivingLicenceNumber'] = t(MESSAGES.drivingLicence);
  if (f.vehicleRegistration && !isVehicleRegistration(f.vehicleRegistration)) e['volunteer.vehicleRegistration'] = t(MESSAGES.vehicleRegistration);
  const from = f.availableFromHour ?? '';
  const to = f.availableToHour ?? '';
  if ((from === '') !== (to === '')) e['volunteer.availableToHour'] = t('Give both the start and the end hour, or neither');
  if (f.workRadiusKm && (Number(f.workRadiusKm) < 1 || Number(f.workRadiusKm) > 50)) e['volunteer.workRadiusKm'] = t('Between 1 and 50 km');
  return e;
}

// Kept for older imports: Pakistani numbers and emails (lib/validate.js)
export const isPhone = isPkPhone;
export const isEmail = emailOk;
