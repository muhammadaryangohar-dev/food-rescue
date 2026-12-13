// Documents (certificate, CNIC, face photo, licence, vehicle papers) and reason dropdowns,
// shared by sign-up, profile, admin and NGO screens. Files go to POST /api/documents as
// base64 (max 3 MB); opening one needs the login token, so it is fetched and shown via an
// object URL.
import { useEffect, useState } from 'react';
import { ExternalLink, FileCheck2, Upload } from 'lucide-react';
import { documentApi, publicApi } from '../../api/index.js';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { DOCUMENT_LABEL } from '../../lib/constants.js';
import { dateTime } from '../../lib/format.js';
import { Button, Field, Input, Select, Tag } from '../ui/index.jsx';

export const MAX_FILE_BYTES = 3 * 1024 * 1024;
export const FILE_TYPES = 'image/jpeg,image/png,image/webp,application/pdf';

// Photos are shrunk in the browser before upload (Neon's free plan holds 0.5 GB): at most
// 1600 px on the longest side, JPEG quality 0.8, which keeps a certificate readable at
// about 200-400 kB. PDFs are sent as they are (max 3 MB).
const SHRINK_ABOVE_BYTES = 300 * 1024;
const MAX_SIDE_PX = 1600;

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The file could not be read'));
    reader.readAsDataURL(blob);
  });
}

async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('This picture could not be opened'));
      i.src = url;
    });
    const scale = Math.min(1, MAX_SIDE_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNG areas become white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A File -> { fileName, mimeType, dataBase64 } ready for documentApi.upload (photos shrunk first). */
export async function fileToUpload(file) {
  if (!file) throw new Error('Choose a file');
  const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (isImage && file.size > SHRINK_ABOVE_BYTES) {
    const dataBase64 = await shrinkImage(file);
    return { fileName: file.name.replace(/\.\w+$/, '') + '.jpg', mimeType: 'image/jpeg', dataBase64 };
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('The file is larger than 3 MB. Choose a smaller file.');
  return { fileName: file.name, mimeType: file.type, dataBase64: await readAsDataUrl(file) };
}

/** Upload several picked files after sign-up: [{ kind, file }] (empty ones are skipped). */
export async function uploadPicked(picked) {
  for (const { kind, file } of picked.filter((p) => p.file)) {
    // eslint-disable-next-line no-await-in-loop
    await documentApi.upload({ kind, ...(await fileToUpload(file)) });
  }
}

/** A file picker field that only remembers the chosen file (upload happens later). */
export function FilePick({ label, hint, file, onPick, error, optional }) {
  // Field takes exactly one child (it links the label to it), so the file name sits outside
  return (
    <div>
      <Field label={label} hint={hint ?? 'A photo (made smaller automatically) or a PDF up to 3 MB.'} error={error} optional={optional}>
        <Input type="file" accept={FILE_TYPES} onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
      </Field>
      {file && <span className="text-ink-soft mt-1 block text-sm">Chosen: {file.name}</span>}
    </div>
  );
}

/** Pick a file and upload it at once (profile pages). */
export function DocumentUploader({ kind, vehicleId, onDone, label }) {
  const [file, setFile] = useState(null);
  const [run, pending] = useAction();
  const upload = () =>
    run(async () => documentApi.upload({ kind, ...(vehicleId ? { vehicleId } : {}), ...(await fileToUpload(file)) }), {
      success: kind === 'FOOD_CERTIFICATE' ? 'Certificate uploaded. It is being read now; an administrator checks it.' : 'Document uploaded.',
      onDone: async () => { setFile(null); await onDone?.(); },
    });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilePick label={label ?? DOCUMENT_LABEL[kind]} file={file} onPick={setFile} />
      <Button size="sm" disabled={!file} loading={!!pending} onClick={upload}><Upload size={15} aria-hidden />Upload</Button>
    </div>
  );
}

/** Opens a document in a new tab (fetched with the login token). */
export function OpenDocument({ id, children = 'Open' }) {
  const [run, pending] = useAction();
  const open = () => run(async () => {
    const url = await documentApi.fileUrl(id);
    window.open(url, '_blank', 'noopener');
  });
  return <Button variant="quiet" size="sm" loading={!!pending} onClick={open}><ExternalLink size={14} aria-hidden />{children}</Button>;
}

/** A document picture shown inline (fetched with the login token), e.g. the rider's face. */
export function DocumentImage({ id, alt, className }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let gone = false;
    let made = null;
    documentApi.fileUrl(id).then((u) => { made = u; if (!gone) setUrl(u); }).catch(() => {});
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  return url ? <img src={url} alt={alt} className={className} /> : <span className={className} aria-hidden />;
}

/** List of documents with an Open button each; shows the certificate scan when there is one. */
export function DocumentList({ documents = [], empty = 'Nothing uploaded yet.' }) {
  if (!documents.length) return <p className="text-ink-soft text-sm">{empty}</p>;
  return (
    <ul className="divide-line divide-y">
      {documents.map((d) => (
        <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-semibold"><FileCheck2 size={15} aria-hidden />{DOCUMENT_LABEL[d.kind] ?? d.kind}</p>
            <p className="text-ink-soft text-sm">{d.fileName} · {dateTime(d.createdAt)}</p>
            {d.kind === 'FOOD_CERTIFICATE' && d.ocrStatus && <ScanResult status={d.ocrStatus} fields={d.ocrFields} />}
          </div>
          <OpenDocument id={d.id} />
        </li>
      ))}
    </ul>
  );
}

function ScanResult({ status, fields }) {
  if (status === 'PENDING') return <Tag tone="info" icon={false}>Being read...</Tag>;
  if (status !== 'DONE') return <p className="text-ink-soft text-sm">{fields?.note ?? fields?.error ?? 'Not scanned: the admin checks it by eye.'}</p>;
  const rows = [['Authority', fields.licenceAuthority], ['Licence number', fields.licenceNumber], ['Expires', fields.licenceExpiresOn], ['Name on it', fields.businessName]].filter(([, v]) => v);
  return (
    <p className="text-sm">
      <span className="text-ink-soft">Read from the scan: </span>
      {rows.length ? rows.map(([k, v]) => `${k}: ${v}`).join(' · ') : 'nothing could be read; check it by eye.'}
    </p>
  );
}

/**
 * Reason dropdown + note. `list` is a key of GET /public/reasons
 * (organisationRejection, riderRejection, handoverShortfall, riderCancellation).
 * value: { reasonCode, note }
 */
export function ReasonPicker({ list, value, onChange, label = 'Reason', required = true }) {
  const query = useApi(() => publicApi.reasons(), []);
  const options = (query.data?.[list] ?? []).map((r) => [r.code, r.code === 'OTHER' ? 'Other (write it below)' : r.message ?? r.code]);
  useEffect(() => {
    if (required && !value?.reasonCode && options.length) onChange({ ...value, reasonCode: options[0][0] });
  }, [options.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid gap-3">
      <Field label={label}>
        <Select value={value?.reasonCode ?? ''} onChange={(e) => onChange({ ...value, reasonCode: e.target.value })} placeholder={required ? undefined : 'No reason'} options={options} />
      </Field>
      <Field label="Note" optional={value?.reasonCode !== 'OTHER'} hint={value?.reasonCode === 'OTHER' ? 'Required for "Other".' : undefined}>
        <Input value={value?.note ?? ''} onChange={(e) => onChange({ ...value, note: e.target.value })} maxLength={300} />
      </Field>
    </div>
  );
}

/** { reasonCode, note } without empty values, for an API body. */
export const reasonBody = (r) => Object.fromEntries(Object.entries(r ?? {}).filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== ''));
