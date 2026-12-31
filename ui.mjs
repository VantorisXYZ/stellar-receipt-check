import {
  units,
  ordersFromCSV,
  reconcile,
  scan,
  transfers,
  accountURL,
} from "./reconcile.mjs";
import { horizon } from "./check.mjs";
const $ = (id) => document.getElementById(id);
const icon = (name) =>
  `<svg class="icon" aria-hidden="true"><use href="./icons.svg#${name}"/></svg>`;
for (const e of document.querySelectorAll("[data-icon]"))
  e.outerHTML = icon(e.dataset.icon);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const short = (s) => s.slice(0, 6) + "…" + s.slice(-5);
const link = (url, s) =>
  `<a target="_blank" rel="noreferrer" href="${url}">${esc(s)} ${icon("arrow-up-right")}</a>`;
const money = (n) => units(n).replace(/\B(?=(\d{3})+\.)/g, ",");
let fixture,
  orders,
  feed,
  active,
  group = "All",
  rows,
  unallocated,
  controller,
  view = "Loading",
  timer;
const decisions = new Map();
function toast(s) {
  $("toast").hidden = false;
  $("toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 3300);
}
function modal(title, html) {
  $("modalTitle").textContent = title;
  $("body").innerHTML = html;
  $("modal").showModal();
}
$("close").onclick = () => $("modal").close();
$("method").onclick = $("guide").onclick = () =>
  modal(
    "How matching works",
    `<p>Vantoris reads the latest 100 payment records for one Stellar Testnet account. The demo uses sample orders and real Testnet transfers.</p>
<h3>1. Check the payer and memo</h3><p>Only successful, single-operation native XLM payments between standard G addresses qualify. We count each transaction hash once. Different payers require review.</p>
<h3>2. Combine installments</h3><p>VT-4107 combines 70 and 50 XLM. VT-4104 received two separate payments of 52. We hold the excess for review. All comparisons use integer stroops.</p>
<h3>3. Investigate an unmatched memo</h3><p>Open VT-4108. We suggest a payment only when one unmatched order and one unallocated transfer uniquely agree on payer, recipient and amount. A suggestion stays separate until you review it. A manual link applies only in this tab. Export before switching batches or reloading.</p>
<p>Limited history can hide earlier payments. Recheck the source before acting. This tool cannot prove wallet ownership, guarantee settlement or prevent reuse across sessions.</p>
${link("https://github.com/VantorisXYZ/stellar-receipt-check", "Code and tests")}`,
  );
function download(name, type, content) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$("import").onclick = () => {
  modal(
    "Import orders",
    `<p>Use a CSV with up to 100 orders for one Testnet recipient. Give each order a unique memo of 1–28 letters, digits, dots, underscores or hyphens, starting with a letter or digit. No quotes or thousands separators.</p>
 <button class="inline" id="template">${icon("file-down")} Download example CSV</button>
 <label>Choose a file<input type="file" id="file" accept=".csv,text/csv"></label>
 <label>Or paste CSV<textarea id="csv" rows="5" spellcheck="false" placeholder="memo,amount,payer,recipient"></textarea></label>
 <p>Only the recipient address goes to Horizon. Orders and review decisions stay in this tab. Starting a new batch clears previous decisions.</p><p id="err" role="alert"></p><button id="load" class="btn primary">Reconcile orders ${icon("arrow-right")}</button>`,
  );
  $("template").onclick = () =>
    download(
      "vantoris-orders.csv",
      "text/csv",
      [
        "memo,amount,payer,recipient",
        ...fixture.orders.map((o) =>
          [o.ref, o.amount, o.sender, o.receiver].join(","),
        ),
      ].join("\n"),
    );
  $("file").onchange = async () => {
    const f = $("file").files[0];
    if (!f) return;
    if (f.size > 50000) {
      $("err").textContent = "File too large. Use a CSV under 50 KB.";
      return;
    }
    $("csv").value = await f.text();
    $("err").textContent = "";
  };
  $("load").onclick = () => {
    try {
      const batch = ordersFromCSV($("csv").value);
      $("modal").close();
      start(batch);
    } catch (e) {
      $("err").textContent = e.message;
    }
  };
};
$("export").onclick = () => {
  const report = {
    network: "Stellar Testnet",
    source: view,
    exported: new Date().toISOString(),
    recipient: orders[0].receiver,
    window:
      "Latest 100 payment records, or the nine recorded demo transfers in snapshot mode",
    excluded: feed.excluded,
    orders: rows.map(({ due, total, ...r }) => ({
      ...r,
      expectedXLM: units(due),
      assignedXLM: units(total),
    })),
    unallocated,
  };
  download(
    "vantoris-reconciliation.json",
    "application/json",
    JSON.stringify(report, (k, v) => (typeof v === "bigint" ? units(v) : v), 2),
  );
  toast("Report exported with transaction evidence");
};
const stateIcon = {
  Review: "circle-alert",
  Matched: "circle-check",
  Awaiting: "clock-3",
};
const badge = (r) =>
  `<span class="badge ${r.group}">${icon(stateIcon[r.group])}${r.status}</span>`;
function paint() {
  ({ rows, unallocated } = reconcile(orders, feed.payments, decisions));
  const done = rows.filter((r) => r.group === "Matched"),
    rev = rows.filter((r) => r.group === "Review"),
    wait = rows.filter((r) => r.group === "Awaiting");
  const sum = (items) => money(items.reduce((v, r) => v + r.due, 0n));
  $("summary").innerHTML =
    `<div class="hero"><div>Matched volume</div><strong>${sum(done)} <small>XLM</small></strong><div class="line">${icon("circle-check")}${done.length} of ${rows.length} orders matched</div></div>
 <button data-filter="Review" class="box metric"><span class="line"><b class="Review">${icon("circle-alert")}</b>Needs review ${icon("arrow-up-right")}</span><strong>${rev.length} <small>${rev.length === 1 ? "order" : "orders"}</small></strong><span>${sum(rev)} XLM expected</span></button>
 <button data-filter="Awaiting" class="box metric"><span class="line"><b class="Awaiting">${icon("clock-3")}</b>Awaiting payment ${icon("arrow-up-right")}</span><strong>${wait.length} <small>${wait.length === 1 ? "order" : "orders"}</small></strong><span>${sum(wait)} XLM expected</span></button>`;
  $("count").textContent = rows.length;
  $("scope").innerHTML =
    `<div class="line"><button class="inline" id="unlinked">${icon("inbox")} ${unallocated.length} unallocated</button> ${link(accountURL(orders[0].receiver), "Horizon records")}</div><p>${view === "Snapshot" ? "Recorded demo transfers" : "Latest " + feed.count + " of up to 100 records · " + feed.excluded + " excluded"} · Native XLM only</p>`;
  $("unlinked").onclick = () =>
    modal(
      "Unallocated payments",
      `<p>Supported payments with no matching order memo or manual link. Suggestions are still unallocated.</p>` +
        (unallocated.map(evidence).join("") ||
          "All eligible payments have an order memo or manual link."),
    );
  renderRows();
}
function renderRows() {
  $("filters").innerHTML = ["All", "Review", "Matched", "Awaiting"]
    .map(
      (g) =>
        `<button data-filter="${g}" aria-pressed="${g === group}">${g}</button>`,
    )
    .join("");
  const q = $("search").value.trim().toLowerCase();
  const list = rows.filter(
    (r) =>
      (group === "All" || group === r.group) &&
      [
        r.ref,
        r.sender,
        r.status,
        ...[...r.hits, r.proposal]
          .filter(Boolean)
          .flatMap((p) => [p.memo, p.id]),
      ].some((v) => v && v.toLowerCase().includes(q)),
  );
  if (!list.some((r) => r.ref === active)) active = list[0]?.ref;
  $("ledger").innerHTML =
    `<div class="tr th"><span>Order</span><span>Due (XLM)</span><span>Linked</span><span>Status</span><span></span></div>` +
    (list
      .map(
        (r) =>
          `<button class="tr" data-order="${r.ref}" aria-pressed="${r.ref === active}"><b>${r.ref}</b><span>${money(r.due)}</span><span>${r.total ? money(r.total) : "—"}</span>${badge(r)}${icon("chevron-right")}</button>`,
      )
      .join("") ||
      '<p class="empty">No orders found. <button class="inline" data-filter="All">Clear filters</button></p>');
  inspect(list.find((r) => r.ref === active));
}
function evidence(p) {
  return `<div class="proof"><div class="line"><strong>${money(p.value)} XLM</strong>${link(horizon + p.id, "Ledger " + p.ledger)}</div>
 <div class="line"><code title="${p.id}">${short(p.id)}</code><span>${esc(p.memo ?? "No text memo")}</span></div>
 <small>${esc(p.at)} · ${short(p.sender)}</small></div>`;
}
function explain(r) {
  switch (r.status) {
    case "Memo mismatch":
      return "One unallocated transfer matches the payer, recipient and amount. Confirm the reference with the payer before linking.";
    case "Manual link":
      return "Manually assigned in this tab. The on-chain memo still differs. Export your report to keep a record.";
    case "Split match":
      return "Separate transfers from the expected payer add up to the full order amount.";
    case "Partial":
      return (
        money(r.due - r.total) +
        " XLM outstanding. Keep this order open for the balance."
      );
    case "Overpaid":
      return (
        money(r.total - r.due) +
        " XLM above the order amount. Check the separate transaction hashes for a repeat payment."
      );
    case "Payer mismatch":
      return "A different payer used this memo. Only amounts from the expected payer count toward the order.";
    case "Ambiguous":
      return "More than one assignment is possible. No suggestion was applied.";
    case "Awaiting":
      return "No matching payment in this window. Check older records before following up.";
    default:
      return "Payer, recipient, native asset, amount and memo all match.";
  }
}
function inspect(r) {
  if (!r) {
    $("detail").innerHTML =
      '<p class="empty">Select an order to inspect its payments.</p>';
    return;
  }
  const p = r.proposal || r.hits[0];
  const compare = (label, left, right, bad) =>
    `<div class="check"><span>${label}</span><strong>${esc(left)}</strong><strong class="${bad ? "diff" : ""}">${esc(right)}</strong></div>`;
  $("detail").innerHTML =
    `<div class="line title"><h2>Order details</h2><span class="push">${icon("panel-right")}</span></div>
 <div class="inside">
 <div class="line"><h3>${r.ref}</h3>${badge(r)}</div>
 <div class="hint ${r.group}">${icon(stateIcon[r.group])}<div>${explain(r)}</div></div>
 <div class="check th"><span>Field</span><span>Expected</span><span>${r.proposal && r.status !== "Manual link" ? "Candidate" : "Observed"}</span></div>
 ${compare("Memo", r.ref, p ? (p.memo ?? "No text memo") : "—", p && p.memo !== r.ref)}
 ${compare("Amount", money(r.due), p ? money(r.proposal?.value ?? r.total) : "—", p && !r.proposal && r.total !== r.due)}
 ${compare("Payer", short(r.sender), !p ? "—" : r.status === "Payer mismatch" ? "Mismatch" : short(p.sender), r.status === "Payer mismatch")}
 ${compare("Recipient", short(r.receiver), p ? short(p.receiver) : "—", false)}
 ${compare("Asset", "Native XLM", p ? "Native XLM" : "—", false)}
 ${r.proposal ? `<button class="btn primary wide" id="review">${r.status === "Manual link" ? "Undo manual link" : "Review suggestion"} ${icon("arrow-right")}</button>` : ""}
 <div class="line evtitle">${r.status === "Memo mismatch" ? "Suggested payment" : "Payment evidence"} <span class="counter">${r.hits.length || Number(!!p)}</span></div>
 ${(r.hits.length ? r.hits : p ? [p] : []).map(evidence).join("") || "<p>No associated transfer.</p>"}
 <button id="addresses" class="inline">View full addresses ${icon("arrow-up-right")}</button>
 </div>`;
  $("addresses").onclick = () =>
    modal(
      r.ref,
      `<p>Expected payer</p><code>${r.sender}</code><p>Recipient</p><code>${r.receiver}</code>` +
        r.hits
          .map((p) => `<p>Observed payer</p><code>${p.sender}</code>`)
          .join(""),
    );
  if (r.proposal)
    $("review").onclick = () => {
      if (r.status === "Manual link") {
        decisions.delete(r.ref);
        paint();
        toast("Manual link removed");
        return;
      }
      modal(
        "Review a possible match",
        `<p>The payer sent <b>${money(p.value)} XLM</b> with memo <b>${esc(p.memo ?? "No text memo")}</b>. You expected <b>${r.ref}</b>.</p>${evidence(p)}<p>Check the payer’s explanation before assigning this receipt. Linking changes only this report. It moves no funds and leaves the ledger unchanged.</p><button id="approve" class="btn primary wide">Link to ${r.ref} in this tab</button>`,
      );
      $("approve").onclick = () => {
        decisions.set(r.ref, p.id);
        $("modal").close();
        group = "All";
        $("search").value = "";
        paint();
        toast("Receipt linked locally · Undo in order details");
      };
    };
}
$("search").oninput = () => renderRows();
$("panel").onclick = (e) => {
  const target = e.target.closest("button");
  if (!target) return;
  if (target.dataset.filter) {
    group = target.dataset.filter;
    $("search").value = "";
    renderRows();
    if (innerWidth < 920) $("ledger").scrollIntoView({ block: "center" });
  }
  if (target.dataset.order) {
    active = target.dataset.order;
    renderRows();
    if (innerWidth < 920) $("detail").scrollIntoView({ block: "start" });
  }
};
function start(batch) {
  orders = batch;
  active = undefined;
  group = "All";
  $("search").value = "";
  decisions.clear();
  sync();
}
async function sync() {
  controller?.abort();
  const req = (controller = new AbortController());
  const demo = orders === fixture.orders,
    recipient = orders[0].receiver;
  $("refresh").disabled = true;
  $("notice").hidden = true;
  $("panel").hidden = true;
  $("export").disabled = true;
  $("demo").hidden = !demo;
  $("reset").hidden = demo;
  $("account").innerHTML = icon("wallet") + short(recipient) + icon("copy");
  $("account").onclick = async () => {
    try {
      await navigator.clipboard.writeText(recipient);
      toast("Testnet recipient copied");
    } catch {
      modal("Testnet recipient", "<code>" + recipient + "</code>");
    }
  };
  $("connection").textContent = "Syncing Horizon…";
  if (demo) {
    view = "Snapshot";
    feed = transfers(fixture.records, recipient);
    paint();
    $("panel").hidden = false;
    $("panel").inert = true;
    $("connection").textContent = "Sample records · Syncing…";
  }
  try {
    const fresh = await scan(
      recipient,
      AbortSignal.any([req.signal, AbortSignal.timeout(12000)]),
    );
    if (req.signal.aborted) return;
    if (
      demo &&
      !fixture.records.every((t) =>
        fresh.payments.some((p) => t.transaction_hash === p.id),
      )
    )
      throw Error("The demo history is incomplete.");
    feed = fresh;
    view = "Horizon";
    $("connection").textContent =
      "Synced " +
      new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }) +
      " · Horizon";
  } catch (e) {
    if (req.signal.aborted) return;
    $("notice").hidden = false;
    $("notice").textContent = demo
      ? "Live demo history unavailable. Showing recorded Testnet data only. Refresh to try again."
      : "Unable to verify this batch. " + e.message;
    $("connection").textContent = demo ? "Snapshot · Not live" : "Not synced";
    if (!demo) {
      $("notice").append(" ");
      const reset = document.createElement("button");
      reset.textContent = "Restore demo";
      reset.className = "inline";
      reset.onclick = () => start(fixture.orders);
      $("notice").append(reset);
      return;
    }
  } finally {
    if (!req.signal.aborted) $("refresh").disabled = false;
  }
  paint();
  $("panel").inert = false;
  $("panel").hidden = false;
  $("export").disabled = false;
}
$("reset").onclick = () => start(fixture.orders);
$("refresh").onclick = sync;
async function route() {
  const single = location.hash === "#receipt";
  $("homeLink").classList.toggle("active", !single);
  $("receiptLink").classList.toggle("active", single);
  $("desk").hidden = single;
  $("lookup").hidden = !single;
  if (single) await import("./lookup.mjs");
}
window.onhashchange = route;
route();
try {
  fixture = await (await fetch("./fixture.json")).json();
  start(fixture.orders);
} catch (e) {
  $("connection").textContent =
    "Could not load sample orders. Reload this page.";
}
