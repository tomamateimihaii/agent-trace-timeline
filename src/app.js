import { filterSpans, formatTime, readTrace } from "./trace.js";

const byId = (id) => document.getElementById(id);
const traceFile = byId("trace-file");
const search = byId("search");
const statusFilter = byId("status-filter");
const rows = byId("span-rows");
const details = byId("detail-fields");
const message = byId("message");

let trace = null;
let selected = null;
let loadVersion = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function describe(span) {
  if (!span) {
    byId("detail-title").textContent = "Span details";
    details.replaceChildren();
    return;
  }
  byId("detail-title").textContent = span.name;
  const fields = [
    ["Span ID", span.id],
    ["Status", span.status === "error" ? "Error" : "Completed"],
    ["Start offset", formatTime(span.offset)],
    ["End offset", formatTime(span.end - span.start + span.offset)],
    ["Duration", formatTime(span.duration)],
  ];
  if (span.parentId) {
    fields.push(["Parent span", span.hasParent ? span.parentId : `${span.parentId} (outside trace)`]);
  }
  details.replaceChildren(...fields.map(([label, value]) => {
    const field = element("div", "detail-field");
    field.append(element("dt", "", label), element("dd", "", value));
    return field;
  }));
}

function selectSpan(span) {
  selected = span?.id ?? null;
  for (const button of rows.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.spanId === selected));
  }
  describe(span);
}

function drawAxis() {
  const track = byId("ticks");
  track.replaceChildren();
  for (const share of trace.duration ? [0, 0.25, 0.5, 0.75, 1] : [0]) {
    const tick = element("span", "tick", formatTime(trace.duration * share));
    tick.style.left = `${share * 100}%`;
    track.append(tick);
  }
}

function spanRow(span) {
  const button = element("button", "span-row");
  button.type = "button";
  button.dataset.spanId = span.id;
  button.setAttribute("aria-label", `${span.name}, ${formatTime(span.duration)}, ${span.status}`);
  const name = element("span", "row-name", span.name);
  name.style.setProperty("--depth", Math.min(span.depth, 6));
  const plot = element("span", "plot");
  plot.setAttribute("aria-hidden", "true");
  const bar = element("span", `bar ${span.status}`, "");
  const scale = trace.duration || 1;
  bar.style.setProperty("--start", `${(span.offset / scale) * 100}%`);
  bar.style.width = `${(span.duration / scale) * 100}%`;
  plot.append(bar);
  button.append(name, plot);
  button.addEventListener("click", () => selectSpan(span));
  return button;
}

function drawRows() {
  if (!trace) return;
  const visible = filterSpans(trace.spans, search.value, statusFilter.value);
  byId("result-count").textContent = `${visible.length} of ${trace.spans.length} spans`;
  const fragment = document.createDocumentFragment();
  for (const span of visible) fragment.append(spanRow(span));
  rows.replaceChildren(fragment);
  byId("no-results").hidden = visible.length > 0;
  selectSpan(visible.find((span) => span.id === selected) ?? visible[0]);
}

async function load(label, read) {
  const request = ++loadVersion;
  message.textContent = "Loading trace…";
  delete message.dataset.error;
  try {
    const next = readTrace(await read());
    if (request !== loadVersion) return;
    trace = next;
    selected = null;
    search.value = "";
    statusFilter.value = "all";
    byId("source-label").textContent = label;
    byId("elapsed").textContent = formatTime(next.duration);
    byId("span-count").textContent = next.spans.length;
    byId("error-count").textContent = next.errors;
    byId("viewer").hidden = false;
    message.textContent = "";
    drawAxis();
    drawRows();
  } catch (error) {
    if (request !== loadVersion) return;
    message.dataset.error = "true";
    message.textContent = error.message;
  }
}

function loadExample() {
  load("Example trace", async () => {
    const response = await fetch("./examples/review.jsonl");
    if (!response.ok) throw new Error("The example trace could not be loaded.");
    return response.text();
  });
}

traceFile.addEventListener("change", () => {
  const [file] = traceFile.files;
  if (file) load(file.name, () => file.text());
  traceFile.value = "";
});
byId("load-example").addEventListener("click", loadExample);
search.addEventListener("input", drawRows);
statusFilter.addEventListener("change", drawRows);
loadExample();
