import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { filterSpans, formatTime, readTrace } from "../src/trace.js";

const row = (id, fields = {}) => ({ id, name: id, start_ms: 10, end_ms: 50, ...fields });
const rows = (...spans) => spans.map((span) => JSON.stringify(span)).join("\n");

test("the bundled trace includes hierarchy, elapsed time, and errors", async () => {
  const text = await readFile(new URL("../examples/review.jsonl", import.meta.url), "utf8");
  const trace = readTrace(text);
  assert.equal(trace.spans.length, 8);
  assert.equal(trace.duration, 1460);
  assert.equal(trace.errors, 1);
  const links = trace.spans.find(({ id }) => id === "links");
  assert.equal(links.depth, 2);
  assert.equal(links.offset, 380);
  assert.equal(links.duration, 445);
  assert.equal(links.status, "error");
});

test("spans are sorted by time and children can arrive before parents", () => {
  const trace = readTrace(rows(
    row("last", { start_ms: 75, end_ms: 90 }),
    row("child", { parent_id: "root" }),
    row("root"),
  ));
  assert.deepEqual(trace.spans.map(({ id, depth }) => [id, depth]), [
    ["root", 0], ["child", 1], ["last", 0],
  ]);
  assert.equal(trace.spans[2].offset, 65);
  assert.equal(trace.duration, 80);
});

test("a partial export still shows spans whose parents are outside the file", () => {
  const trace = readTrace(rows(
    row("child", { parent_id: "outside" }),
    row("grandchild", { parent_id: "child" }),
  ));
  assert.equal(trace.spans[0].hasParent, false);
  assert.equal(trace.spans[0].parentId, "outside");
  assert.equal(trace.spans[1].depth, 1);
});

test("BOM, blank lines, single spans, and zero-length intervals are supported", () => {
  const trace = readTrace("\uFEFF\r\n" + rows(row("instant", { start_ms: 25, end_ms: 25 })) + "\r\n");
  assert.equal(trace.duration, 0);
  assert.equal(trace.spans[0].offset, 0);
  assert.equal(trace.spans[0].status, "ok");
  assert.equal(formatTime(trace.duration), "0 ms");
});

test("duplicate IDs and cycles give clear errors", () => {
  assert.throws(() => readTrace(rows(row("a"), row("a"))), /Line 2 repeats span ID/);
  assert.throws(() => readTrace(rows(row("a", { parent_id: "a" }))), /Parent cycle/);
  assert.throws(() => readTrace(rows(
    row("a", { parent_id: "b" }), row("b", { parent_id: "a" }),
  )), /Parent cycle/);
});

test("invalid span values are reported with their source line", () => {
  for (const [source, message] of [
    ["no JSON", /Line 1 is invalid JSON/],
    [rows(row("ok")) + "\n[1]", /Line 2 needs a JSON object/],
    [rows(row("a", { name: "" })), /non-empty name/],
    [rows(row("a", { start_ms: "10" })), /nonnegative start_ms/],
    [rows(row("a", { end_ms: -1 })), /nonnegative end_ms/],
    [rows(row("a", { end_ms: 1 })), /ends before it starts/],
    [rows(row("a", { parent_id: 8 })), /non-empty parent_id/],
    [rows(row("a", { status: "deferred" })), /needs status/],
    ["\n", /no spans/],
  ]) {
    assert.throws(() => readTrace(source), message);
  }
});

test("search matches names or IDs and combines with the status filter", () => {
  const { spans } = readTrace(rows(
    row("summary", { name: "Write notes" }),
    row("links", { name: "Check notes", status: "error" }),
  ));
  assert.deepEqual(filterSpans(spans, " NOTES ", "error").map(({ id }) => id), ["links"]);
  assert.deepEqual(filterSpans(spans, "summary", "all").map(({ id }) => id), ["summary"]);
  assert.deepEqual(filterSpans(spans, "", "ok").map(({ id }) => id), ["summary"]);
  assert.deepEqual(filterSpans(spans, "absent", "all"), []);
});
