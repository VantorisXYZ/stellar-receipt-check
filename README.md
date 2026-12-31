# Vantoris · Stellar Reconcile

**Which orders can a support team match to the ledger, and which need a conversation?** Import a merchant order list, read one Testnet account and inspect the exceptions. No seed, wallet, server account or API key.

[Open the live workspace](https://vantorisxyz.github.io/stellar-receipt-check/) · [Check one receipt](https://vantorisxyz.github.io/stellar-receipt-check/#receipt) · [Inspect the merchant account](https://horizon-testnet.stellar.org/accounts/GBFCEMQRZY665SOUQBCQX2W7UQQVLJN7PN7BHKUTKIQ42QJNBOH4U56M/payments?order=desc&limit=100&join=transactions)

## How to run

From this folder with Node.js 22 or later, run

```sh
node serve.mjs
```

Open [localhost](http://127.0.0.1:8788/) in a current browser. No dependencies, builds, environment variables or remote fonts. Internet access is needed for Horizon.

## A 60-second review

1. Inspect **VT-4108**. The sender paid 84.50 XLM with the digits transposed. The ledger memo is VT-4180. Follow the ledger link. Review the suggestion, link it in this tab and undo it. Matched volume moves from 252.25 to 336.75 XLM and back.
2. Compare **VT-4107** and **VT-4104**. Two installments cover the first invoice. Two distinct transfers overpay the second. A repeated copy of the same hash would count only once.
3. Filter **Review**, search for 4106 and see the 11.25 XLM shortfall. Export a JSON report containing the source, decisions, amounts, hashes and unallocated transfers.
4. Open **Import orders**, download the example CSV and change a due amount. Reconcile again. The browser queries only the recipient. Use test data.
5. Open **Receipt check** to look up a transaction hash independently, including the original equal-amount pair.

## Evidence from Stellar Testnet

Eight fictional orders use nine actual transfers sent with the Stellar JS SDK between Friendbot-funded test accounts. Test XLM has no monetary value. The original receipt checker adds two more transactions. All hashes link to public Horizon responses.

| Ledger | Memo | XLM | Transaction |
| --- | --- | ---: | --- |
| 6539100 | VT-4180 | 84.50 | [125712396a41a7e7c6ddf910211a50381aebe15ba422fb2a5cbc6ec87f12246b](https://horizon-testnet.stellar.org/transactions/125712396a41a7e7c6ddf910211a50381aebe15ba422fb2a5cbc6ec87f12246b) |
| 6539099 | VT-4107 | 50.00 | [a32983c9f4dc2ca9cd8cbe877ed58a0b39838d2974f9d1c243ec4bbb0352adbc](https://horizon-testnet.stellar.org/transactions/a32983c9f4dc2ca9cd8cbe877ed58a0b39838d2974f9d1c243ec4bbb0352adbc) |
| 6539098 | VT-4107 | 70.00 | [fabac03a06fd1d8282a9f6312fa10724ac1d9170ecb3763ebd7eadfc9c657de3](https://horizon-testnet.stellar.org/transactions/fabac03a06fd1d8282a9f6312fa10724ac1d9170ecb3763ebd7eadfc9c657de3) |
| 6539097 | VT-4106 | 20.00 | [36f08516af988df60d32f0f8ff0e4a3bd266d78034570b4cb97dd31cdaeab522](https://horizon-testnet.stellar.org/transactions/36f08516af988df60d32f0f8ff0e4a3bd266d78034570b4cb97dd31cdaeab522) |
| 6539096 | VT-4105 | 68.00 | [94f32152fd0450898b3ad1ccbf451a041953002a6f5969759eb5779e6db84fe8](https://horizon-testnet.stellar.org/transactions/94f32152fd0450898b3ad1ccbf451a041953002a6f5969759eb5779e6db84fe8) |
| 6539095 | VT-4104 | 52.00 | [d17931e0d04472f45330e040554e51f186b35a4bda2ba1a4d9c505afc5aaf3f2](https://horizon-testnet.stellar.org/transactions/d17931e0d04472f45330e040554e51f186b35a4bda2ba1a4d9c505afc5aaf3f2) |
| 6539094 | VT-4104 | 52.00 | [1b0c4c05669201fda207031d7a9f46048519d0c097df09e386377f3ceabd3d5e](https://horizon-testnet.stellar.org/transactions/1b0c4c05669201fda207031d7a9f46048519d0c097df09e386377f3ceabd3d5e) |
| 6539093 | VT-4103 | 24.75 | [bdd79e2e8274dd693e134f55de7912ba903939d8a5fdb310d466a55590419277](https://horizon-testnet.stellar.org/transactions/bdd79e2e8274dd693e134f55de7912ba903939d8a5fdb310d466a55590419277) |
| 6539092 | VT-4101 | 39.50 | [d8e2cb1b83426e08dade3418cee433978828a829524fed578e72b004dff2ac1e](https://horizon-testnet.stellar.org/transactions/d8e2cb1b83426e08dade3418cee433978828a829524fed578e72b004dff2ac1e) |
| 6538723 | VANTORIS-7841 | 7.25 | [76a3a0f27103576879e8f9c3300d396d821798e174e69c48fbb83bf4a38aea70](https://horizon-testnet.stellar.org/transactions/76a3a0f27103576879e8f9c3300d396d821798e174e69c48fbb83bf4a38aea70) |
| 6538724 | VANTORIS-7847 | 7.25 | [722a3616524e38a80d6cb2756072c10e045cf8ff9114b2b388e1457df438eaa6](https://horizon-testnet.stellar.org/transactions/722a3616524e38a80d6cb2756072c10e045cf8ff9114b2b388e1457df438eaa6) |

## Verification and design

- `node --test test.mjs` runs 19 offline tests, including ambiguous candidates, duplicate hashes, one-stroop differences, issued lookalikes and stale manual decisions.
- `node verify-live.mjs` checks all 11 transfers against Horizon without fallback. A reset or truncated history can make this fail.
- `reconcile.mjs` separates CSV validation, record normalization and assignment. Only one successful direct native XLM operation per transaction, standard G accounts, and a single merchant per batch. The memo selects an order. Exact payer and recipient checks gate the sum. A competing payer triggers review. All sums use integer stroops.
- An orphan payment may be suggested only when both the invoice and the payment have exactly one candidate with matching payer, recipient and value. Reserved memos cannot be reassigned. A manual decision is keyed to the invoice and hash, rechecked on refresh, and never writes to Stellar.
- `check.mjs` verifies individual hashes against both the transaction and operation. Only the hash goes to Horizon in this view.
- CSV format is `memo,amount,payer,recipient` with 1–100 rows, no quotation marks, unique simple ASCII memo IDs and decimal amounts with at most seven fractional digits. A G address is shape-checked and compared literally. Use the example file from the Import dialog.

## Scope and trust

This prototype trusts the public Horizon server. The inbox reads the latest 100 payment records, including records later excluded. It cannot detect older deposits, establish identity, confirm a customer's intent or prevent receipt reuse across devices. A match is evidence for review. Never use it alone to release goods. Production would require authenticated invoices, durable allocation history, pagination and access controls.

The demo shows a labeled snapshot from fixture.json if the nine transfers are unavailable. It contains a normalized subset of actual ledger responses. User imports never substitute sample data. Decisions exist only in memory until you change batches or reload. Reports include public addresses and order details, so keep them private.

Built for Stellar Hacks Full Orbit. Vantoris existed before the event. The standalone Stellar integration, Testnet examples, reconciliation logic, UI and tests are new event work. AI assisted development and documentation. The self-hosted Inter font and Lucide icons have their own license notices in this repository.
