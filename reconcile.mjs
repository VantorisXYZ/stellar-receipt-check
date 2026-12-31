import { stroops, validate } from "./check.mjs";
const hash = /^[a-f0-9]{64}$/;
export function units(n) {
  const sign = n < 0n ? "-" : "";
  if (n < 0n) n = -n;
  return (
    sign +
    String(n / 10000000n) +
    "." +
    String(n % 10000000n)
      .padStart(7, "0")
      .replace(/0+$/, "")
      .padEnd(2, "0")
  );
}
export function ordersFromCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (
    lines.shift()?.trim() !== "memo,amount,payer,recipient" ||
    lines.length < 1 ||
    lines.length > 100
  )
    throw Error("Use the CSV template with 1–100 orders.");
  const seen = new Set();
  let recipient;
  return lines.map((s, j) => {
    const parts = s.split(",").map((x) => x.trim());
    const [ref, amount, sender, receiver] = parts;
    if (parts.length !== 4 || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,27}$/.test(ref))
      throw Error(
        "Line " + (j + 2) + ": use a simple memo ID and four fields.",
      );
    validate({ id: "0".repeat(64), sender, receiver, amount, ref });
    if (seen.has(ref)) throw Error("Every order needs a unique memo.");
    if (sender === receiver || (recipient && receiver !== recipient))
      throw Error(
        "Use a single merchant address and distinct payers from the merchant.",
      );
    recipient = receiver;
    seen.add(ref);
    return { ref, amount, sender, receiver };
  });
}
export function transfers(records, receiver) {
  const seen = new Set(),
    payments = [];
  let excluded = 0;
  for (const op of records) {
    const t = op.transaction;
    if (
      op.type !== "payment" ||
      op.to !== receiver ||
      op.from === op.to ||
      op.asset_type !== "native" ||
      op.transaction_successful !== true ||
      !t ||
      t.successful !== true ||
      t.operation_count !== 1 ||
      t.hash !== op.transaction_hash ||
      !hash.test(t.hash) ||
      !Number.isInteger(t.ledger) ||
      op.to_muxed ||
      op.from_muxed ||
      op.source_account_muxed ||
      t.source_account_muxed ||
      op.source_account !== op.from ||
      !/^G[A-Z2-7]{55}$/.test(op.from) ||
      seen.has(t.hash)
    ) {
      excluded++;
      continue;
    }
    seen.add(t.hash);
    payments.push({
      sender: op.from,
      receiver: op.to,
      value: stroops(op.amount),
      memo: t.memo_type === "text" ? t.memo : null,
      id: t.hash,
      ledger: t.ledger,
      at: t.created_at,
    });
  }
  return { payments, excluded };
}
export function reconcile(orders, payments, decisions = new Map()) {
  const reserved = new Set(orders.map((o) => o.ref));
  const rows = orders.map((o) => {
    const due = stroops(o.amount);
    const hits = payments.filter(
      (p) => p.receiver === o.receiver && p.memo === o.ref,
    );
    const valid = hits.filter((p) => p.sender === o.sender);
    const total = valid.reduce((n, p) => n + p.value, 0n);
    const status =
      valid.length !== hits.length
        ? "Payer mismatch"
        : total === 0n
          ? "Awaiting"
          : total < due
            ? "Partial"
            : total > due
              ? "Overpaid"
              : valid.length > 1
                ? "Split match"
                : "Matched";
    return { ...o, due, hits, total, status };
  });
  // A suggested receipt must be unique in BOTH directions. Never take another invoice's memo.
  const unused = payments.filter((p) => !reserved.has(p.memo));
  const candidates = rows.filter((r) => !r.hits.length);
  const fits = (r, p) =>
    p.sender === r.sender && p.receiver === r.receiver && p.value === r.due;
  for (const r of candidates) {
    const options = unused.filter((p) => fits(r, p));
    if (!options.length) continue;
    if (
      options.length !== 1 ||
      candidates.filter((o) => fits(o, options[0])).length !== 1
    ) {
      r.status = "Ambiguous";
      continue;
    }
    r.proposal = options[0];
    r.status = "Memo mismatch";
    if (decisions.get(r.ref) === r.proposal.id) {
      r.status = "Manual link";
      r.hits = [r.proposal];
      r.total = r.due;
    }
  }
  const linked = new Set(rows.flatMap((r) => r.hits.map((p) => p.id)));
  for (const r of rows)
    r.group = ["Matched", "Split match", "Manual link"].includes(r.status)
      ? "Matched"
      : r.status === "Awaiting"
        ? "Awaiting"
        : "Review";
  return { rows, unallocated: unused.filter((p) => !linked.has(p.id)) };
}
export const accountURL = (recipient) =>
  "https://horizon-testnet.stellar.org/accounts/" +
  recipient +
  "/payments?order=desc&limit=100&join=transactions";
export async function scan(recipient, signal) {
  if (!/^G[A-Z2-7]{55}$/.test(recipient))
    throw Error("Invalid merchant address.");
  const response = await fetch(accountURL(recipient), {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok)
    throw Error(
      "Horizon returned " +
        response.status +
        ". Check the Testnet account and retry.",
    );
  const records = (await response.json())._embedded.records;
  if (!Array.isArray(records)) throw Error("Invalid Horizon response.");
  return { ...transfers(records, recipient), count: records.length };
}
