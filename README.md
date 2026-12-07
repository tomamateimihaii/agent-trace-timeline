# Agent Trace Timeline

See how the steps in an agent run overlap. Open a JSONL trace to see time bars, parent spans, and errors. Select a row to inspect its start, end, and duration. Filter by span name, ID, or status while keeping the full trace's time scale.

## Run locally

Serve this directory with any static file server. With Python installed, run the following command and open the local address it prints.

```sh
python -m http.server 8765 --bind 127.0.0.1
```

The bundled review trace loads at startup. Choose **Open trace** to inspect your own file. The browser reads the selected file locally and renders the timeline.

## Trace format

Use one UTF-8 JSON object per line. Each span needs a unique string `id`, a `name`, and finite nonnegative numbers for `start_ms` and `end_ms`.

```json
{"id":"run","name":"Review artifacts","start_ms":0,"end_ms":750}
{"id":"check","parent_id":"run","name":"Check source links","start_ms":110,"end_ms":400,"status":"error"}
```

Use `parent_id` for nesting and `status` for either `ok` or `error`. Missing status defaults to `ok`. Parent IDs omitted from a partial export are shown in the span details. Times are displayed relative to the earliest start. The parser reports the line for invalid spans and rejects duplicate IDs and parent cycles.

## Develop

Run the model tests with Node.js 22 or later.

```sh
npm test
```
