function requiredText(value, field, line) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Line ${line} needs a non-empty ${field}.`);
  }
  return value;
}

function milliseconds(value, field, line) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`Line ${line} needs a finite, nonnegative ${field}.`);
  }
  return value;
}

function spanDepths(byId) {
  const depths = new Map();
  for (const first of byId.values()) {
    const chain = [];
    const visited = new Set();
    let span = first;
    while (span && !depths.has(span.id)) {
      if (visited.has(span.id)) {
        throw new Error(`Parent cycle at span ${JSON.stringify(span.id)}.`);
      }
      visited.add(span.id);
      chain.push(span.id);
      span = byId.get(span.parentId);
    }

    let depth = span ? depths.get(span.id) + 1 : 0;
    for (const id of chain.reverse()) {
      depths.set(id, depth);
      depth += 1;
    }
  }
  return depths;
}

export function readTrace(source) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  const byId = new Map();
  let firstStart = Infinity;
  let lastEnd = 0;
  let errors = 0;

  for (const [index, text] of lines.entries()) {
    if (text.trim() === "") continue;
    const line = index + 1;
    let row;
    try {
      row = JSON.parse(text);
    } catch {
      throw new Error(`Line ${line} is invalid JSON.`);
    }
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Line ${line} needs a JSON object.`);
    }

    const id = requiredText(row.id, "id", line);
    const name = requiredText(row.name, "name", line);
    if (byId.has(id)) throw new Error(`Line ${line} repeats span ID ${JSON.stringify(id)}.`);
    const start = milliseconds(row.start_ms, "start_ms", line);
    const end = milliseconds(row.end_ms, "end_ms", line);
    if (end < start) throw new Error(`Line ${line} ends before it starts.`);
    const parentId = row.parent_id == null ? null : requiredText(row.parent_id, "parent_id", line);
    const status = row.status ?? "ok";
    if (status !== "ok" && status !== "error") {
      throw new Error(`Line ${line} needs status "ok" or "error".`);
    }

    byId.set(id, { id, name, start, end, parentId, status });
    firstStart = Math.min(firstStart, start);
    lastEnd = Math.max(lastEnd, end);
    errors += Number(status === "error");
  }
  if (byId.size === 0) throw new Error("The trace has no spans.");

  const depths = spanDepths(byId);
  const spans = [...byId.values()].map((span) => ({
    ...span,
    depth: depths.get(span.id),
    offset: span.start - firstStart,
    duration: span.end - span.start,
    hasParent: byId.has(span.parentId),
  }));
  spans.sort((a, b) => a.start - b.start || a.depth - b.depth);
  return { spans, duration: lastEnd - firstStart, errors };
}

export function filterSpans(spans, search, status) {
  const term = search.trim().toLowerCase();
  return spans.filter((span) => {
    const statusMatches = status === "all" || span.status === status;
    return statusMatches && (span.name.toLowerCase().includes(term) || span.id.toLowerCase().includes(term));
  });
}

export function formatTime(ms) {
  if (ms >= 1000) return `${Number((ms / 1000).toFixed(2))} s`;
  return `${Number(ms.toFixed(2))} ms`;
}
