import assert from "node:assert/strict";
import test from "node:test";
import {
  escapeHtml,
  normalizeRecipient,
  parseContactPayload,
} from "../lib/contact-validation.ts";

function validPayload() {
  return {
    firstName: "Давид",
    lastName: "Крстов",
    email: "david@example.com",
    topic: "product",
    message: "Сакам повеќе информации за моделот.",
    website: "",
    elapsedMs: 5_000,
    lang: "mk",
  };
}

test("accepts and trims a valid contact request", () => {
  const payload = validPayload();
  payload.firstName = "  Давид  ";

  assert.deepEqual(parseContactPayload(payload), {
    firstName: "Давид",
    lastName: "Крстов",
    email: "david@example.com",
    topic: "product",
    message: "Сакам повеќе информации за моделот.",
    lang: "mk",
  });
});

test("rejects honeypot spam and submissions completed too quickly", () => {
  assert.equal(parseContactPayload({ ...validPayload(), website: "spam" }), null);
  assert.equal(parseContactPayload({ ...validPayload(), elapsedMs: 500 }), null);
});

test("accepts a form that stayed open for a long time", () => {
  const dayMs = 24 * 60 * 60 * 1000;
  assert.notEqual(parseContactPayload({ ...validPayload(), elapsedMs: dayMs }), null);
});

test("rejects a missing or malformed elapsed time", () => {
  for (const elapsedMs of [undefined, null, "5000", Number.NaN, -5_000]) {
    assert.equal(parseContactPayload({ ...validPayload(), elapsedMs }), null);
  }
});

test("rejects invalid email, topic and short messages", () => {
  assert.equal(parseContactPayload({ ...validPayload(), email: "invalid" }), null);
  assert.equal(parseContactPayload({ ...validPayload(), topic: "unknown" }), null);
  assert.equal(parseContactPayload({ ...validPayload(), topic: "constructor" }), null);
  assert.equal(parseContactPayload({ ...validPayload(), topic: "__proto__" }), null);
  assert.equal(parseContactPayload({ ...validPayload(), message: "short" }), null);
});

test("normalizes unsupported languages to Macedonian", () => {
  assert.equal(parseContactPayload({ ...validPayload(), lang: "de" })?.lang, "mk");
});

test("treats aliases of one mailbox as the same auto-reply recipient", () => {
  assert.equal(normalizeRecipient(" Ana+1@Example.com "), "ana@example.com");
  assert.equal(normalizeRecipient("a.n.a+x@googlemail.com"), "ana@gmail.com");
  assert.equal(normalizeRecipient("a.na@example.com"), "a.na@example.com");
});

test("escapes HTML used in notification and auto-reply emails", () => {
  assert.equal(
    escapeHtml(`<script>alert("x")</script> & 'test'`),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#039;test&#039;"
  );
});
