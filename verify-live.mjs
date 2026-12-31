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
