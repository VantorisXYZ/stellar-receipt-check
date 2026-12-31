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
import { ordersFromCSV, transfers, reconcile, units } from "./reconcile.mjs";
const { orders, records } = JSON.parse(
  readFileSync(new URL("./fixture.json", import.meta.url)),
);
const receiver = orders[0].receiver;
const { payments } = transfers(records, receiver);
const result = reconcile(orders, payments);
const header = "memo,amount,payer,recipient\n";
const line = "VT-1,1.0," + orders[0].sender + "," + receiver;
test("Nine ledger records cover eight invoices", () => {
  assert.equal(payments.length, 9);
  assert.deepEqual(
    result.rows.map((r) => r.status),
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
  assert.equal(result.unallocated.length, 1);
});
test("Two distinct payments with the same memo count separately", () => {
  assert.equal(units(result.rows[1].total), "120.00");
  assert.equal(units(result.rows[4].total), "104.00");
  assert.equal(units(result.rows[2].due - result.rows[2].total), "11.25");
});
test("A repeated hash cannot inflate a batch", () => {
  assert.equal(
    transfers([...records, ...records], receiver).payments.length,
    9,
  );
});
test("Suggestions do not auto-credit a typo", () => {
  const r = result.rows[0];
  assert.equal(r.proposal.memo, "VT-4180");
  assert.equal(r.total, 0n);
  const reviewed = reconcile(
    orders,
    payments,
    new Map([[r.ref, r.proposal.id]]),
  );
  assert.equal(reviewed.rows[0].status, "Manual link");
  assert.equal(reviewed.unallocated.length, 0);
});
test("A manual decision cannot override new exact evidence", () => {
  const p = result.rows[0].proposal;
  const a = reconcile(
    orders,
    [...payments, { ...p, memo: orders[0].ref, id: "a".repeat(64) }],
    new Map([[orders[0].ref, p.id]]),
  );
  assert.equal(a.rows[0].status, "Matched");
  assert.equal(a.unallocated[0].id, p.id);
});
test("Ambiguity on either side prevents a manual suggestion", () => {
  const p = result.rows[0].proposal;
  const double = [...orders, { ...orders[0], ref: "VT-X" }];
  for (const r of [
    reconcile(double, payments),
    reconcile(orders, [...payments, { ...p, id: "b".repeat(64) }]),
  ]) {
    assert.equal(r.rows[0].status, "Ambiguous");
    assert.equal(r.rows[0].proposal, undefined);
  }
});
test("A reference reserved by another invoice is never suggested", () => {
  const rs = reconcile(
    [...orders, { ...orders[0], ref: "VT-4180", sender: e.sender }],
    payments,
  );
  assert.equal(rs.rows[0].status, "Awaiting");
  assert.equal(rs.rows.at(-1).status, "Payer mismatch");
});
test("Ignore foreign accounts, failed operations, non-native assets and multi-operation transfers", () => {
  const p = records[0];
  for (const patch of [
    { to: e.receiver },
    { transaction_successful: false },
    { asset_type: "credit_alphanum4", asset_code: "XLM" },
    { transaction: { ...p.transaction, operation_count: 2 } },
    { transaction_hash: "b".repeat(64) },
    { to_muxed: "M" },
  ])
    assert.equal(transfers([{ ...p, ...patch }], receiver).payments.length, 0);
});
test("CSV is constrained to unique references for a single recipient", () => {
  assert.equal(ordersFromCSV(header + line)[0].ref, "VT-1");
  for (const csv of [
    line + "\n" + line,
    line + "\n" + line.replace("VT-1", "VT-2").replace(receiver, e.receiver),
    line.replace("VT-1", "<bad>"),
    line.replace("1.0", "1e5"),
  ])
    assert.throws(() => ordersFromCSV(header + csv));
});
test("Formatting keeps one stroop and the full asset range", () => {
  for (const amount of ["0.0000001", "922337203685.4775807", "9.00"])
    assert.equal(units(stroops(amount)), amount);
});
