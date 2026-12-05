/**
 * Employee registration form (translated from the company's Sinhala paper form).
 * Plain constants only: used by the database schema, the server and the browser.
 */

/** "How did you hear about us?" — one choice. */
export const HEARD_FROM = ["poster", "leaflet", "newspaper", "facebook", "messenger", "office", "employee"] as const;
export type HeardFrom = (typeof HEARD_FROM)[number];

export const HEARD_FROM_LABELS: Record<HeardFrom, string> = {
  poster: "Poster",
  leaflet: "Leaflet",
  newspaper: "Newspaper",
  facebook: "Facebook",
  messenger: "Messenger",
  office: "Office",
  employee: "Employee (referral)",
};

/** The 25 districts of Sri Lanka. */
export const DISTRICTS = [
  "Ampara", "Anuradhapura", "Badulla", "Batticaloa", "Colombo", "Galle", "Gampaha", "Hambantota", "Jaffna", "Kalutara", "Kandy", "Kegalle", "Kilinochchi",
  "Kurunegala", "Mannar", "Matale", "Matara", "Monaragala", "Mullaitivu", "Nuwara Eliya", "Polonnaruwa", "Puttalam", "Ratnapura", "Trincomalee", "Vavuniya",
] as const;

/**
 * Attachments handed over at registration (ticked = has an image). The client decides what
 * each one holds, so they are just numbered. The keys are the original document columns
 * (GN certificate = Attachment 1 … Birth certificate = Attachment 5), so images saved
 * earlier keep their place.
 */
export const DOCUMENTS = [
  { key: "docGnCertificate", label: "Attachment 1" },
  { key: "docNicCopy", label: "Attachment 2" },
  { key: "docPoliceCertificate", label: "Attachment 3" },
  { key: "docCharacterCertificate", label: "Attachment 4" },
  { key: "docBirthCertificate", label: "Attachment 5" },
] as const;
export type DocumentKey = (typeof DOCUMENTS)[number]["key"];

/**
 * Rules on the form ("Rules & agreement"). Only Caregivers have rules; every other type
 * signs just the declaration ("Agreement") — use rulesFor(designation).
 */
export const RULES = [
  "If caught intoxicated — fine Rs. 5,000.",
  "Looking after two patients without permission — fine Rs. 3,000.",
  "If caught stealing — referred to the relevant authorities for legal action.",
  "Using other people's belongings is prohibited.",
  "Causing disputes in the boarding house — fine Rs. 1,000.",
  "When leaving the company, the employee must come to the head office and hand in a resignation.",
] as const;

/** Types that get the rules and the full declaration (about patients). */
export const FULL_RULES_DESIGNATIONS = ["Caregiver"] as const;
export const hasFullRules = (designation: string | null | undefined) => (FULL_RULES_DESIGNATIONS as readonly string[]).includes(designation ?? "");

/** The rules for this employee type (English or Sinhala); none for non-caregivers. */
export function rulesFor(designation: string | null | undefined, si = false): readonly string[] {
  return hasFullRules(designation) ? (si ? RULES_SI : RULES) : [];
}

/** The declaration the employee signs, with the company name from Settings. */
export function declarationText(company: string, designation: string | null | undefined) {
  const name = company.trim() || "the company";
  return (
    (hasFullRules(designation)
      ? `I, the above-named, join ${name} from the date above and agree to the rules above. ` +
        "I will not work dishonestly, or against the company's rules, with the patients the company assigns to me. "
      : "I will not work dishonestly or against the company's rules. ") +
    "If I am found doing so, I agree to pay back to the company the money paid to me from my first day of work to my last day, " +
    "and I give my consent to any legal action needed for this."
  );
}

/** Webcam photo: square, this many pixels. Small JPEG (≈ 30–80 KB). */
export const PHOTO_SIZE = 480;
/** Largest photo the server accepts (decoded bytes). */
export const PHOTO_MAX_BYTES = 600 * 1024;

/** Document images: up to this many per document, resized in the browser (longest side, px). */
export const DOC_IMAGES_MAX = 5;
export const DOC_IMAGE_SIDE = 1600;
/** Largest document image the server accepts (decoded bytes); the browser aims for ~300–500 KB. */
export const DOC_IMAGE_MAX_BYTES = 700 * 1024;

/* ---------------------------------------------------------------------------
 * Sinhala versions — the wording of the company's paper form, for the Sinhala print.
 * ------------------------------------------------------------------------- */

export const HEARD_FROM_LABELS_SI: Record<HeardFrom, string> = {
  poster: "පෝස්ටර්",
  leaflet: "ලීෆ්ලට්",
  newspaper: "පත්තර",
  facebook: "ෆේස්බුක්",
  messenger: "මැසෙන්ජර්",
  office: "ඔෆිස්",
  employee: "සේවක",
};

export const DOCUMENT_LABELS_SI: Record<DocumentKey, string> = {
  docGnCertificate: "ඇමුණුම 1",
  docNicCopy: "ඇමුණුම 2",
  docPoliceCertificate: "ඇමුණුම 3",
  docCharacterCertificate: "ඇමුණුම 4",
  docBirthCertificate: "ඇමුණුම 5",
};

export const RULES_SI = [
  "බීමත්ව අසුවුවහොත් දඩ මුදල රුපියල් 5000.",
  "අවසර නොමැතිව රෝගීන් දෙදෙනෙකු බැලීම දඩ මුදල රුපියල් 3000.",
  "සොරකම් කිරීමට අසුවුවහොත් නීතිමය කටයුතු සඳහා අදාළ අංශ වලට යොමු කිරීම.",
  "අන් අයගේ බඩු භාණ්ඩ පාවිච්චිය තහනම්.",
  "බෝඩිම තුළ ආරවුල් ඇති කිරීම දඩ මුදල රුපියල් 1000.",
  "ආයතනයෙන් ඉවත් වීමේදී ප්‍රධාන කාර්යාලයට පැමිණ අස්වීම භාරදිය යුතුයි.",
] as const;

/** The Sinhala declaration, with the Sinhala company name from Settings (or the English one). */
export function declarationTextSi(company: string, designation: string | null | undefined) {
  const name = company.trim();
  const joins = name ? `${name} ආයතනයට` : "ආයතනයට";
  return (
    (hasFullRules(designation)
      ? `ඉහත නම සඳහන් මා අද දින සිට ${joins} බැඳී රාජකාරී කටයුතු සිදු කරන අතර, ඉහත සඳහන් නීතිරීති සඳහා මා එකඟ වන බවත්, ` +
        "ආයතනයෙන් මා වෙත ලබා දෙන රෝගීන් වෙත ආයතනික නීතිරීති වලට පටහැනිව හෝ වංචනිකව සේවය නොකරන බවත්, "
      : "මා ආයතනික නීතිරීති වලට පටහැනිව හෝ වංචනිකව සේවය නොකරන බවත්, ") +
    "එසේ සේවය කරන බවට අසුවුවහොත් සේවය ආරම්භක දින සිට අවසන් දින දක්වා ගෙවූ මුදල් ආයතනයට ආපසු ගෙවීමට එකඟ වන බවත්, " +
    "ඒ සඳහා අවශ්‍ය නීතිමය ක්‍රියාමාර්ග ගැනීමට මාගේ එකඟත්වය ලබා දෙන බවත් මෙයින් සහතික කරමි."
  );
}
