import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compare, stroops } from "./check.mjs";
const e = JSON.parse(readFileSync(new URL("./examples.json", import.meta.url)));
const input = { ...e, id: e.examples[0] };
const tx = {
  hash: input.id,
  successful: true,
  operation_count: 1,
  memo_type: "text",
  memo: e.ref,
};
const op = {
  type: "payment",
  from: e.sender,
  source_account: e.sender,
  to: e.receiver,
  transaction_successful: true,
  asset_type: "native",
  amount: e.amount,
  transaction_hash: tx.hash,
};
const check = (i = {}, t = {}, o = {}) =>
  compare({ ...input, ...i }, { ...tx, ...t }, [{ ...op, ...o }]).match;
test("Exact amount", () => assert.equal(check({ amount: "7.25" }), true));
test("One stroop short", () =>
  assert.equal(check({ amount: "7.2500001" }), false));
test("Bad input", () => {
  for (const a of ["1e3", "-1", "0", "0.00000001", "922337203685.4775808"])
    assert.throws(() => stroops(a));
});
test("Issued asset named XLM", () =>
  assert.equal(
    check({}, {}, { asset_type: "credit_alphanum4", asset_code: "XLM" }),
    false,
  ));
test("Wrong memo", () =>
  assert.equal(check({}, { memo: "VANTORIS-7847" }), false));
test("Missing memo", () =>
  assert.equal(check({}, { memo_type: "none" }), false));
test("Wrong payer or recipient", () => {
  assert.equal(check({ sender: e.receiver }), false);
  assert.equal(check({ receiver: e.sender }), false);
});
test("Failed or complex transaction", () => {
  for (const t of [
    { successful: false },
    { operation_count: 2 },
    { hash: e.examples[1] },
  ])
    assert.throws(() => check({}, t));
});
test("Ambiguous or invalid operation", () => {
  for (const o of [
    { type: "path_payment_strict_send" },
    { from_muxed: "M" },
    { transaction_hash: e.examples[1] },
    { transaction_successful: false },
  ])
    assert.throws(() => check({}, {}, o));
});
