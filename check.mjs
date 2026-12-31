export const horizon = "https://horizon-testnet.stellar.org/transactions/";
const account = /^G[A-Z2-7]{55}$/;
const hash = /^[0-9a-f]{64}$/;
export function stroops(text) {
  if (
    typeof text !== "string" ||
    !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,7})?$/.test(text)
  )
    throw Error("Use an XLM amount with at most seven decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const n = BigInt(whole + fraction.padEnd(7, "0"));
  if (n <= 0n || n > 9223372036854775807n)
    throw Error("Amount outside Stellar payment range.");
  return n;
}
export function validate(i) {
  if (!hash.test(i.id)) throw Error("Enter a 64-character transaction hash.");
  if (!account.test(i.receiver) || !account.test(i.sender))
    throw Error("Use public G addresses only.");
  if (!i.ref || new TextEncoder().encode(i.ref).length > 28)
    throw Error("Provide a text memo of 1–28 bytes.");
  stroops(i.amount);
}
export function compare(i, tx, records) {
  validate(i);
  if (
    tx.hash !== i.id ||
    tx.successful !== true ||
    tx.operation_count !== 1 ||
    records.length !== 1
  )
    throw Error(
      "Cannot verify. Use a successful transaction with exactly one payment.",
    );
  const op = records[0];
  if (
    op.transaction_hash !== tx.hash ||
    op.transaction_successful !== true ||
    op.type !== "payment" ||
    op.from_muxed ||
    op.to_muxed ||
    op.source_account_muxed ||
    tx.source_account_muxed ||
    !account.test(op.from) ||
    !account.test(op.to) ||
    op.from !== op.source_account
  )
    throw Error(
      "Unsupported or inconsistent operation. Only direct G-account payments are supported.",
    );
  const native = op.asset_type === "native";
  const checks = [
    ["Payer", op.from === i.sender, op.from],
    ["Recipient", op.to === i.receiver, op.to],
    [
      "Asset",
      native,
      native ? "XLM" : (op.asset_code || "Unknown") + " · non-native",
    ],
    ["Amount", stroops(i.amount) === stroops(op.amount), op.amount],
    [
      "Order memo",
      tx.memo_type === "text" && tx.memo === i.ref,
      tx.memo_type === "text" ? tx.memo : "Missing text memo",
    ],
  ];
  return {
    checks,
    match: checks.every((row) => row[1]),
    ledger: tx.ledger,
    at: tx.created_at,
  };
}
export async function verify(i, signal) {
  validate(i);
  const root = horizon + i.id;
  const rows = await Promise.all(
    [root, root + "/operations?limit=2"].map(async (url) => {
      const res = await fetch(url, {
        signal,
        referrerPolicy: "no-referrer",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      });
      if (!res.ok)
        throw Error(
          "Horizon returned " +
            res.status +
            ". Check the testnet hash or retry later.",
        );
      return res.json();
    }),
  );
  return compare(i, rows[0], rows[1]._embedded.records);
}
