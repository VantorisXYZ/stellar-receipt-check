import { verify, horizon } from "./check.mjs";
const el = (id) => document.getElementById(id);
const fields = ["sender", "receiver", "amount", "ref", "id"];
let request;
function reset() {
  request?.abort();
  el("checks").replaceChildren();
  el("source").replaceChildren();
  el("total").textContent = "";
  el("outcome").className = "";
  el("outcome").textContent = "Ready to check";
  el("message").textContent = "Run a new check for these details.";
  el("run").disabled = false;
}
function mark(n) {
  for (const [j, id] of ["good", "wrong"].entries())
    el(id).setAttribute("aria-pressed", String(j === n));
}
async function check() {
  reset();
  const i = Object.fromEntries(fields.map((k) => [k, el(k).value]));
  i.id = i.id.toLowerCase().trim();
  const active = (request = new AbortController());
  el("run").disabled = true;
  el("outcome").textContent = "Reading Stellar…";
  el("message").textContent =
    "Looking up the transaction and its operation on Horizon.";
  try {
    const r = await verify(
      i,
      AbortSignal.any([active.signal, AbortSignal.timeout(25000)]),
    );
    if (active.signal.aborted) return;
    const count = r.checks.filter((x) => x[1]).length;
    el("total").textContent = count + " / 5 matched";
    el("outcome").className = r.match ? "pass" : "fail";
    el("outcome").textContent = r.match ? "Payment matches" : "Review payment";
    el("message").textContent = r.match
      ? "All five fields match the order."
      : "Different from the order: " +
        r.checks
          .filter((c) => !c[1])
          .map((c) => c[0])
          .join(", ") +
        ".";
    for (const [label, ok, value] of r.checks) {
      const row = document.createElement("div"),
        left = document.createElement("div"),
        detail = document.createElement("code"),
        state = document.createElement("b");
      row.className = "row";
      detail.textContent = value;
      left.append(label, detail);
      state.textContent = ok ? "Match" : "Mismatch";
      state.className = ok ? "yes" : "no";
      row.append(left, state);
      el("checks").append(row);
    }
    const a = document.createElement("a");
    a.textContent = "Ledger " + r.ledger + " · View on Horizon ↗";
    a.href = horizon + i.id;
    a.target = "_blank";
    a.rel = "noreferrer";
    el("source").append(a);
  } catch (e) {
    if (active.signal.aborted) return;
    el("outcome").textContent = "Unverified";
    el("message").textContent = e.message;
  } finally {
    if (!active.signal.aborted) el("run").disabled = false;
  }
}
el("form").oninput = () => {
  reset();
  mark(-1);
};
el("form").onsubmit = (e) => {
  e.preventDefault();
  check();
  if (innerWidth < 771) el("outcome").scrollIntoView({ block: "center" });
};
try {
  const demo = await (await fetch("./examples.json")).json();
  function sample(n) {
    for (const k of fields)
      el(k).value = k === "id" ? demo.examples[n] : demo[k];
    mark(n);
    check();
  }
  el("good").onclick = () => sample(0);
  el("wrong").onclick = () => sample(1);
  sample(0);
} catch {
  el("message").textContent =
    "Examples unavailable. Enter your own testnet payment.";
}
