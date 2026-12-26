// Editor rating: the score box must start blank (no silent 0), and completing an
// entry with a blank score must redirect focus to the score box — never a red error.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../src/ListEditor.jsx", import.meta.url), "utf8");

// --- Functional: evaluate the self-contained pure block (DEFAULT_FORM..validListEntryForm)
const start = source.indexOf("const DEFAULT_FORM");
const end = source.indexOf("const hasLocalTracking");
assert.ok(start > 0 && end > start, "pure form block not found in ListEditor.jsx");
const block = source.slice(start, end).replace(/^export /gm, "");
const fns = new Function(
  `${block}; return { scoreForForm, normalizeListEntryForm, validListEntryForm, listEntryChanges };`,
)();
const { scoreForForm, normalizeListEntryForm, validListEntryForm, listEntryChanges } = fns;

// Blank whenever there is no positive rating to show.
assert.equal(scoreForForm(0), "", "stored 0 shows blank, not a deliberate-looking 0");
assert.equal(scoreForForm(""), "", "blank stays blank");
assert.equal(scoreForForm(null), "", "null shows blank");
assert.equal(scoreForForm(undefined), "", "undefined shows blank");
assert.equal(scoreForForm(NaN), "", "NaN shows blank");
assert.equal(scoreForForm(-3), "", "negative shows blank");
// Real ratings pass through untouched (numbers and typed strings).
assert.equal(scoreForForm(8), 8);
assert.equal(scoreForForm(10), 10);
assert.equal(scoreForForm("7.5"), 7.5);
assert.equal(scoreForForm("9"), 9);

// Payload normalization stays numeric: a deliberately-sent blank becomes 0 only
// through normalize, and blank-vs-stored-0 produces no phantom change.
assert.equal(normalizeListEntryForm({ score: "" }).score, 0);
const noPhantom = listEntryChanges(
  { status: "PLANNING", progress: 0, score: 0, repeat: 0, notes: "" },
  { status: "PLANNING", progress: 0, score: "", repeat: 0, notes: "" },
);
assert.equal(Object.hasOwn(noPhantom, "score"), false, "blank box vs stored 0 is not an edit");

// Blank score is locally valid (so Save stays enabled and the gate can redirect
// focus instead of showing a validation error); malformed scores still fail.
const base = { status: "COMPLETED", progress: 12, score: "", repeat: 0, notes: "" };
assert.equal(validListEntryForm(base, 12, false), true, "blank score passes local validity");
assert.equal(validListEntryForm({ ...base, score: "8.5" }, 12, false), true, "AniList decimal ok");
assert.equal(validListEntryForm({ ...base, score: "8.5" }, 12, true), false, "MAL whole-number rule intact");
assert.equal(validListEntryForm({ ...base, score: "11" }, 12, false), false, "out of range rejected");
assert.equal(validListEntryForm({ ...base, score: "abc" }, 12, false), false, "non-numeric rejected");

// --- Wiring: every seeding path blanks the score.
const count = (needle) => source.split(needle).length - 1;
assert.ok(count("next.score = scoreForForm(next.score);") >= 2, "initial form + localEntry effect blank the score");
assert.ok(source.includes("score: scoreForForm(profileEntry.score)"), "profile prefill blanks 0");
assert.ok(source.includes("score: scoreForForm(source.entry.score)"), "remote prefill blanks 0");
assert.ok(count("fields.score = scoreForForm(fields.score);") >= 2, "remote-seed copies blank the score");
assert.ok(source.includes("out.score = scoreForForm(out.score);"), "profile-fields seed blanks the score");

// --- Wiring: COMPLETED + blank redirects to the score box before anything saves.
const gate = "if (needsRatingRedirect()) { focusScoreBox(); return; }";
assert.equal(count(gate), 2, "gate present in both saveLocally and syncToProvider");
const defStart = source.indexOf("const needsRatingRedirect");
const defEnd = source.indexOf("\n  };", source.indexOf("const focusScoreBox", defStart)) + 5;
const redirectDef = source.slice(defStart, defEnd);
assert.ok(redirectDef.includes('form.status === "COMPLETED"'), "gate only triggers when completing");
assert.ok(redirectDef.includes('form.score === ""'), "gate triggers on blank score");
assert.ok(redirectDef.includes("scoreInputRef.current"), "focus helper uses the score input ref");
assert.ok(redirectDef.includes("scrollIntoView"), "focus helper scrolls the box into view");
assert.ok(redirectDef.includes(".focus"), "focus helper focuses the box");
assert.ok(!redirectDef.includes("setError"), "redirect path sets no error (no red styling)");

// Sync gate runs before the red validation error branch.
const syncStart = source.indexOf("const syncToProvider");
const gateAt = source.indexOf(gate, syncStart);
const redAt = source.indexOf("!validListEntryForm(form, episodes, isMal)", syncStart);
assert.ok(gateAt > syncStart && gateAt < redAt, "sync redirects to the score box before the validation error");

// Score input carries the ref and no invalid/error styling hooks.
assert.equal(count("ref={scoreInputRef}"), 1, "score input has the focus ref");
const scoreInputAt = source.indexOf('aria-label="Score out of 10"');
const around = source.slice(Math.max(0, scoreInputAt - 300), scoreInputAt + 300);
assert.ok(!/invalid|error/i.test(around), "no red/invalid styling on the score box");

console.log("editor-rating: 22/22 checks passed");
