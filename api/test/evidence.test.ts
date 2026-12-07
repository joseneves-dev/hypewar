import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = await mkdtemp(path.join(tmpdir(), "hw-evidence-"));
process.env.EVIDENCE_DIR = root;
const { saveEvidence, mergeIntoDaily } = await import("../src/evidence.ts");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const doc = (i: number) => JSON.stringify({ takenAt: new Date(Date.UTC(2026, 11, 5, 10, i)).toISOString(), values: { a: i }, response: { data: [{ note: "line\nbreak" }] } });

test("readings anchored on Solana keep their own file; the rest are lines whose hash is the reading's", async () => {
  const t1 = new Date(Date.UTC(2026, 11, 6, 9, 0));
  const t2 = new Date(Date.UTC(2026, 11, 6, 9, 1));
  assert.equal(await saveEvidence(7, t1, doc(1), true), `/evidence/7/${t1.getTime()}.json`);
  assert.equal(await readFile(path.join(root, "7", `${t1.getTime()}.json`), "utf8"), doc(1));
  assert.equal(await saveEvidence(7, t1, doc(2), false), "/evidence/7/readings-2026-12-06.txt");
  assert.equal(await saveEvidence(7, t2, doc(3), false), "/evidence/7/readings-2026-12-06.txt");
  const lines = (await readFile(path.join(root, "7", "readings-2026-12-06.txt"), "utf8")).split("\n");
  assert.deepEqual(lines.map((l) => l && sha(l)), [sha(doc(2)), sha(doc(3)), ""]);
  await assert.rejects(saveEvidence(7, t2, "{\n}", false));
});

test("merging copies matching files once, survives a re-run and a line cut short, and skips changed files", async () => {
  const dir = path.join(root, "9");
  await saveEvidence(9, new Date(Date.UTC(2026, 11, 5)), doc(0), false); // creates the dir and today's daily file
  for (const i of [1, 2, 3]) await writeFile(path.join(dir, `${i}.json`), doc(i));
  const entries = [1, 2, 3].map((i) => ({ file: `${i}.json`, sha256: sha(doc(i)) }));
  entries[2].sha256 = sha("something else"); // file 3 no longer matches the hash on record

  const daily = path.join(dir, "readings-2026-12-05.txt");
  await writeFile(daily, (await readFile(daily, "utf8")) + doc(1) + "\n" + '{"cut sh'); // 1 already merged, then a crash
  assert.deepEqual(await mergeIntoDaily(dir, "2026-12-05", entries), ["1.json", "2.json"]);
  assert.deepEqual(await mergeIntoDaily(dir, "2026-12-05", entries), ["1.json", "2.json"]); // re-run adds nothing
  const lines = (await readFile(daily, "utf8")).split("\n").filter(Boolean);
  assert.deepEqual(lines, [doc(0), doc(1), '{"cut sh', doc(2)]);
  assert.ok((await readdir(dir)).includes("3.json"));
  assert.deepEqual(await mergeIntoDaily(dir, "2026-12-05", [{ file: "missing.json", sha256: "x" }]), []);
});
