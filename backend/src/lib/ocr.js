// Certificate scan (change list items 2 and 13): read the restaurant name, licence number,
// issuing authority and expiry date from an uploaded food authority certificate, so the
// admin only has to check them.
//
// Uses Tesseract (free OCR that runs on this server, no account or key) through the
// optional package `tesseract.js`. If it is not installed, or the file is a PDF, the scan
// is SKIPPED and the admin types the details instead: nothing else breaks.
// Install once with:  npm install tesseract.js   (it downloads the English model on first use)

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SCAN_TIMEOUT_MS = 60_000;

let enginePromise = null;
async function engine() {
  if (!enginePromise) {
    enginePromise = import('tesseract.js').then(
      (m) => m.default ?? m,
      () => null, // not installed
    );
  }
  return enginePromise;
}

export async function ocrAvailable() {
  return !!(await engine());
}

/** Text in an image, or { skipped } / throws. */
export async function readText(buffer, mimeType) {
  if (!IMAGE_TYPES.includes(mimeType)) return { skipped: 'Only JPG, PNG or WebP pictures can be scanned; a PDF is checked by the admin by eye.' };
  // Not in tests: a real scan downloads the English model and finishes after the test ends
  // Production default is OFF: the scanner needs several hundred MB of memory, which can stop a
  // small free server. Set OCR_PROVIDER=on to use it there anyway.
  const off = process.env.OCR_PROVIDER === 'off' || (process.env.NODE_ENV === 'production' && process.env.OCR_PROVIDER !== 'on');
  if (process.env.NODE_ENV === 'test' || off) return { skipped: 'The scanner is turned off here; the admin enters the details.' };
  const tesseract = await engine();
  if (!tesseract) return { skipped: 'The scanner (tesseract.js) is not installed on this server; the admin enters the details.' };
  const work = tesseract.recognize(buffer, 'eng').then((r) => r.data.text);
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('The scan took too long')), SCAN_TIMEOUT_MS));
  return { text: await Promise.race([work, timeout]) };
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** "31/12/2027", "31-12-27", "2027-12-31" or "31 December 2027" -> "2027-12-31", else null. */
export function parseDate(s) {
  if (!s) return null;
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
  m = s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})[,\s]+(\d{4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) return iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  return null;
}
function iso(y, mo, d) {
  const date = new Date(Date.UTC(y, mo, d));
  if (date.getUTCMonth() !== mo || y < 2000 || y > 2100) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Pick the certificate details out of scanned text. Each field is null when not found;
 * the admin always checks the result before approving.
 */
export function parseCertificate(text) {
  const t = String(text || '').replace(/\r/g, '');
  const lower = t.toLowerCase();
  let licenceAuthority = null;
  if (/punjab\s+food\s+authority|\bpfa\b/i.test(t)) licenceAuthority = 'Punjab Food Authority';
  else if (/islamabad\s+food\s+authority|\bict\s+food\s+authority|\bifa\b/i.test(t)) licenceAuthority = 'Islamabad Food Authority';

  // Stay on one line and need a digit, so a title like "Food Business Licence" followed by
  // "Business Name" on the next line is not read as licence number "BUSINESS"
  const num = [...t.matchAll(/(?:licen[cs]e|registration|certificate|reg)[ \t]*(?:no|number|#)?\.?[ \t]*[:#-]?[ \t]*([A-Z0-9][A-Z0-9/-]{3,30})/gi)]
    .find((m) => /\d/.test(m[1]));
  const exp = t.match(/(?:valid\s*(?:up\s*)?(?:to|till|until)|expir\w*(?:\s*on)?|date\s*of\s*expiry)\s*[:-]?\s*([0-9A-Za-z ,/.-]{6,25})/i);
  const name = t.match(/(?:name\s+of\s+(?:the\s+)?(?:business|premises|establishment|food\s+business|outlet)|business\s+name|premises\s+name)\s*[:-]?\s*([^\n]{2,80})/i);

  return {
    licenceAuthority,
    licenceNumber: num ? num[1].replace(/[.,]$/, '').toUpperCase() : null,
    licenceExpiresOn: exp ? parseDate(exp[1]) : null,
    businessName: name ? name[1].trim() : null,
    looksLikeCertificate: /food\s+authority|licen[cs]e|certificate/.test(lower),
  };
}
