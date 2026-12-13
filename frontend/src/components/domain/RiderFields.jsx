// Food Rider details, shared by sign-up and the rider's profile.
import { VEHICLE_CAPACITY, VEHICLE_CHOICES, VEHICLE_LABEL } from '../../lib/constants.js';
import { hourLabel } from '../../lib/format.js';
import { Field, Input, Select } from '../ui/index.jsx';
import { AreaInput, useAreas } from './LocationFields.jsx';

const HOURS = Array.from({ length: 24 }, (_, h) => [String(h), hourLabel(h)]);

export default function RiderFields({ values, set, errors = {}, prefix = 'volunteer.' }) {
  const areas = useAreas();
  const bind = (key) => ({ value: values[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });
  const err = (key) => errors[`${prefix}${key}`] ?? errors[key];
  return (
    <>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">Your vehicle</legend>
        <Field label="Vehicle" error={err('vehicleType')}>
          <Select {...bind('vehicleType')} onChange={(e) => set({ vehicleType: e.target.value, maxServings: String(VEHICLE_CAPACITY[e.target.value] ?? '') })} placeholder="Choose one" options={VEHICLE_CHOICES.map((v) => [v, VEHICLE_LABEL[v]])} />
        </Field>
        <Field label="Most servings you can carry" hint="Tasks bigger than this are marked and cannot be claimed." error={err('maxServings')}>
          <Input type="number" min={1} max={500} inputMode="numeric" {...bind('maxServings')} />
        </Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">Emergency contact</legend>
        <Field label="Contact's name" error={err('emergencyContactName')}><Input {...bind('emergencyContactName')} maxLength={100} /></Field>
        <Field label="Contact's phone" hint="Someone else's number, not yours." error={err('emergencyContactPhone')}><Input type="tel" {...bind('emergencyContactPhone')} /></Field>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="font-display mb-3 text-xl font-bold">When and where you ride</legend>
        <Field label="Your area" optional error={err('serviceArea')}><AreaInput areas={areas} value={values.serviceArea} onChange={(serviceArea) => set({ serviceArea })} /></Field>
        <Field label="Work radius in km" optional hint="1 to 50. Default 10." error={err('workRadiusKm')}><Input type="number" min={1} max={50} {...bind('workRadiusKm')} /></Field>
        <Field label="Available from" optional hint="Pakistan time. Leave both empty for any time." error={err('availableFromHour')}><Select {...bind('availableFromHour')} placeholder="Any time" options={HOURS} /></Field>
        <Field label="Available until" optional error={err('availableToHour')}><Select {...bind('availableToHour')} placeholder="Any time" options={HOURS} /></Field>
        <Field label="Availability note" optional error={err('availability')} className="sm:col-span-2"><Input {...bind('availability')} placeholder="e.g. Evenings and weekends" maxLength={200} /></Field>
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

/** Client-side checks that mirror the server's rider rules. */
export function riderErrors(f) {
  const e = {};
  if (!f.vehicleType) e['volunteer.vehicleType'] = 'Choose a vehicle';
  if (f.maxServings && (Number(f.maxServings) < 1 || Number(f.maxServings) > 500 || !Number.isInteger(Number(f.maxServings)))) e['volunteer.maxServings'] = 'A whole number from 1 to 500';
  if ((f.emergencyContactName ?? '').trim().length < 2) e['volunteer.emergencyContactName'] = 'Emergency contact name is required';
  if (!isPhone(f.emergencyContactPhone)) e['volunteer.emergencyContactPhone'] = 'Enter a valid phone number';
  const from = f.availableFromHour ?? '';
  const to = f.availableToHour ?? '';
  if ((from === '') !== (to === '')) e['volunteer.availableToHour'] = 'Give both the start and the end hour, or neither';
  if (f.workRadiusKm && (Number(f.workRadiusKm) < 1 || Number(f.workRadiusKm) > 50)) e['volunteer.workRadiusKm'] = 'Between 1 and 50 km';
  return e;
}

export const isPhone = (v) => /^\+?[0-9 -]{7,20}$/.test((v ?? '').trim());
export const isEmail = (v) => /^\S+@\S+\.\S+$/.test((v ?? '').trim());
