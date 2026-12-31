# Vantoris | Stellar Receipt Check

A customer sends you a Stellar payment hash. The amount matches, but does it belong to the order in front of you? Vantoris compares the actual payment operation and transaction memo with the order you expected.

This standalone **Stellar Testnet** demo was built for Stellar Hacks Full Orbit. It uses public Horizon data. No wallet, seed phrase, API key or mainnet funds are needed.

## How to run

Clone this repository and run the following command from its root with Node.js 22 or newer installed.

```sh
node serve.mjs
```

Open [the local demo](http://127.0.0.1:8788/) in a current browser with internet access. There are no package installs or environment variables. The demo automatically loads the matching example. Select **Wrong memo** to compare a second real transfer against the same order. Change any expected field and run the check again.

## Ledger evidence

Both payments sent 7.2500000 test XLM between the same two test accounts. The expected memo is `VANTORIS-7841`.

| Ledger | Transaction on Stellar Testnet | Expected result |
| --- | --- | --- |
| 6538723 | [76a3a0f27103576879e8f9c3300d396d821798e174e69c48fbb83bf4a38aea70](https://horizon-testnet.stellar.org/transactions/76a3a0f27103576879e8f9c3300d396d821798e174e69c48fbb83bf4a38aea70) | Five matches |
| 6538724 | [722a3616524e38a80d6cb2756072c10e045cf8ff9114b2b388e1457df438eaa6](https://horizon-testnet.stellar.org/transactions/722a3616524e38a80d6cb2756072c10e045cf8ff9114b2b388e1457df438eaa6) | Four matches. Memo ends in 7847 |

The accounts were funded through Friendbot. Two test payments with different text memos were made with the Stellar JavaScript SDK. The application never needs their signing keys. The sample order and hashes in examples.json are inputs, not cached results.

## Checks

- `node --test test.mjs` runs nine offline tests using synthetic inputs, including one stroop differences and a non-native asset named XLM.
- `node verify-live.mjs` retrieves both transactions and their operations from Horizon and asserts the expected differences.
- check.mjs requires a successful transaction and exactly one direct payment. It links the operation back to the hash, checks the operation source as payer, and compares destination, native asset, amount in integer stroops and the exact text memo.
- ui.mjs clears a stale result if an input changes, including during a pending lookup. Only the hash is placed in the Horizon requests. No server-side order storage or analytics.

## Scope

The verifier trusts Horizon. It cannot establish customer identity, prevent receipt reuse, or authorize releasing goods. A merchant would need an authenticated invoice and a durable record of consumed receipts. Only direct G-account XLM payments with text memos are supported. No path payments, muxed accounts, smart contracts or mainnet. Testnet resets or a Horizon outage may make examples unavailable. An unavailable receipt is never marked as verified.

This repository covers the new Stellar integration only. It does not require the existing Vantoris website, browser extension or backend. Code and documentation were developed with AI assistance.
