import { verify } from "./check.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const example = JSON.parse(
  readFileSync(new URL("./examples.json", import.meta.url)),
);
for (const [index, id] of example.examples.entries()) {
  const r = await verify({ ...example, id }, AbortSignal.timeout(30000));
  console.log(
    id,
    r.ledger,
    r.match,
    r.checks.filter((x) => !x[1]),
  );
  assert.equal(r.match, index === 0);
  assert.deepEqual(
    r.checks.filter((x) => !x[1]).map((x) => x[0]),
    index ? ["Order memo"] : [],
  );
}
import { scan, reconcile, transfers } from "./reconcile.mjs";
const { orders, records } = JSON.parse(
  readFileSync(new URL("./fixture.json", import.meta.url)),
);
const recipient = orders[0].receiver;
const { payments } = await scan(recipient, AbortSignal.timeout(30000));
const saved = transfers(records, recipient).payments;
assert.equal(saved.length, 9);
for (const expected of saved) {
  assert.deepEqual(
    payments.find((p) => p.id === expected.id),
    expected,
  );
  console.log("Verified", expected.memo, expected.id);
}
const ids = new Set(saved.map((p) => p.id));
assert.deepEqual(
  reconcile(
    orders,
    payments.filter((p) => ids.has(p.id)),
  ).rows.map((r) => r.status),
  [
    "Memo mismatch",
    "Split match",
    "Partial",
    "Matched",
    "Overpaid",
    "Matched",
    "Awaiting",
    "Matched",
  ],
);
console.log("All eleven Testnet payments checked.");
