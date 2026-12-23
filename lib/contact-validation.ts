export const TOPIC_LABELS: Record<string, string> = {
  product: "Барање за производ",
  order: "Набавка / нарачка",
  technical: "Технички прашања",
  collaboration: "Соработка",
  other: "Друго",
};

export const TOPIC_LABELS_EN: Record<string, string> = {
  product: "Product inquiry",
  order: "Purchase / order",
  technical: "Technical question",
  collaboration: "Partnership",
  other: "Other",
};

const LIMITS = {
  name: 60,
  email: 254,
  message: 3000,
} as const;

const MIN_FORM_COMPLETION_MS = 1_500;
const MAX_FORM_AGE_MS = 2 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARACTER_PATTERN = /[\u0000-\u001F\u007F]/;

export type ContactPayload = {
  firstName: string;
  lastName: string;
  email: string;
  topic: keyof typeof TOPIC_LABELS;
  message: string;
  lang: "mk" | "en";
};

function isStringWithinLimit(
  value: unknown,
  minLength: number,
  maxLength: number
): value is string {
  const length = typeof value === "string" ? value.trim().length : 0;
  return (
    typeof value === "string" &&
    length >= minLength &&
    length <= maxLength
  );
}

export function parseContactPayload(
  body: unknown,
  now = Date.now()
): ContactPayload | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }

  const { firstName, lastName, email, topic, message, website, startedAt, lang } =
    body as Record<string, unknown>;
  const completionTime =
    typeof startedAt === "number" ? now - startedAt : Number.NaN;

  if (
    website !== "" ||
    !Number.isFinite(completionTime) ||
    completionTime < MIN_FORM_COMPLETION_MS ||
    completionTime > MAX_FORM_AGE_MS ||
    !isStringWithinLimit(firstName, 2, LIMITS.name) ||
    CONTROL_CHARACTER_PATTERN.test(firstName) ||
    !isStringWithinLimit(lastName, 2, LIMITS.name) ||
    CONTROL_CHARACTER_PATTERN.test(lastName) ||
    !isStringWithinLimit(email, 3, LIMITS.email) ||
    !EMAIL_PATTERN.test(email.trim()) ||
    typeof topic !== "string" ||
    !Object.hasOwn(TOPIC_LABELS, topic) ||
    !isStringWithinLimit(message, 10, LIMITS.message)
  ) {
    return null;
  }

  return {
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    email: email.trim(),
    topic,
    message: message.trim(),
    lang: lang === "en" ? "en" : "mk",
  };
}

/** Maps aliases of one mailbox ("+tag", Gmail dots) to a single address. */
export function normalizeRecipient(email: string): string {
  const [localPart, domain] = email.trim().toLowerCase().split("@");
  const mailbox = localPart.split("+")[0] || localPart;
  const isGmail = domain === "gmail.com" || domain === "googlemail.com";
  return isGmail
    ? `${mailbox.replaceAll(".", "")}@gmail.com`
    : `${mailbox}@${domain}`;
}

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character] ?? character
  );
}
