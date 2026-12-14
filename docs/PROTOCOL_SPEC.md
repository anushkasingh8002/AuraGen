# AuraGen WebSocket Protocol Specification

## 1. Transport & Message Envelope

All client–server communication runs over native WebSockets (`ws` on the backend, `AuraSocket` in `frontend/src/lib/socket.ts`).

### Connection Guarantees (`server/index.js`, `server/ws/send.js`)
- **Origin allowlist:** Only `Origin` headers listed in `config.ALLOWED_ORIGINS` are accepted; other origins are closed with `1008` (`Origin not allowed`).
- **Session cap:** Maximum concurrent connections `MAX_SESSIONS = 500` (excess closed with `1013` `Server busy`).
- **Frame size cap:** Maximum incoming frame size `MAX_MESSAGE_BYTES = 64 * 1024` (64 KB; oversized frames fail with `1009`).
- **Flood protection:** Sliding 1-second cap `MAX_MESSAGES_PER_SEC = 100` per socket (exceeding closes with `1008` `Message rate limit exceeded`).
- **Heartbeat & backpressure:** Server pings every `30,000 ms` and drops outbound sends when `socket.bufferedAmount > 1 MB`.
- **Client reconnect (`AuraSocket`):** Exponential backoff starting at `1,000 ms`, capped at `30,000 ms`, plus `0–250 ms` jitter.

### JSON Envelope
Every protocol message conforms to:
```json
{
  "type": "string",
  "sessionId": "string",
  "payload": {}
}
```
- **`type`** (`string`, required): Event discriminator.
- **`sessionId`** (`string`, required): Server-assigned UUID (`crypto.randomUUID()`). On `session:start`, clients may send `""`; once `session:ready` arrives, the client stores `sessionId` and includes it on every subsequent message. Server outbound envelopes always set `sessionId` to the connection's `session.id`.
- **`payload`** (`object | array`, required): Event-specific payload (defaults to `{}` on the server if omitted).

Messages other than `session:start` received before `session:start` completes are ignored with `ws:session_not_started`.

---

## 2. Event Dictionary

### A. Lifecycle & Handshake

#### 1. `session:start` (Client -> Server)
Initializes the session's `10,000 ms` telemetry sliding window and redesign trigger state machine.
```json
{
  "type": "session:start",
  "sessionId": "",
  "payload": {
    "formId": "loan-application-v1",
    "section": "personal"
  }
}
```
- `payload.formId`: String (truncated to 64 chars server-side; defaults to `null` if non-string).
- `payload.section`: Optional active section identifier sent by the frontend.

#### 2. `session:ready` (Server -> Client)
Acknowledges session initialization and delivers the server-assigned `sessionId`.
```json
{
  "type": "session:ready",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {}
}
```

---

### B. Telemetry & Scoring

#### 3. `telemetry:batch` (Client -> Server)
Batched interaction stream flushed every **`500 ms`** (`BATCH_INTERVAL_MS = 500`), capped at **`200` events** per batch (`MAX_BATCH_EVENTS = 200`; client drops oldest on overflow, server rejects batches with `payload.length > 200`). Typed input values are **never** collected or sent.
```json
{
  "type": "telemetry:batch",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": [
    { "k": "move", "v": 0.337, "t": 1797226268467 },
    { "k": "focus", "f": "monthlyIncome", "t": 1797226268468 },
    { "k": "click", "f": "monthlyIncome", "rage": true, "inert": false, "t": 1797226268550 },
    { "k": "input", "f": "monthlyIncome", "t": 1797226268797 },
    { "k": "blur", "f": "monthlyIncome", "t": 1797226268900 },
    { "k": "error", "f": "monthlyIncome", "t": 1797226268950 }
  ]
}
```

Event union (`useFrictionEngine.ts` / `server/friction/sessionWindow.js`):
- **Move:** `{ "k": "move", "v": number, "t": number }`
  - Mouse speed in `px/ms` (`v >= 0`), sampled with a **`50 ms`** throttle (`MOVE_THROTTLE_MS = 50`).
- **Click:** `{ "k": "click", "f": string | null, "rage": boolean, "inert": boolean, "t": number }`
  - `rage`: `true` when `>= 3` clicks occur within **`1,000 ms`** and **`30 px`** radius (`RAGE_CLICK_WINDOW_MS = 1000`, `RAGE_CLICK_THRESHOLD = 3`, `RAGE_CLICK_RADIUS_PX = 30`).
  - `inert`: `true` when clicked target is outside `INTERACTIVE_SELECTOR` (`a[href], button, input, select, textarea, label, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], [contenteditable="true"]`), has `.disabled === true`, or has `aria-disabled="true"`.
- **Field lifecycle / validation:** `{ "k": "focus" | "blur" | "input" | "error", "f": string, "t": number }`
  - `f` is resolved in order: closest `[data-field-id]` -> `name` -> `id`.
  - `error` events are emitted by `useFrictionEngine.ts` when a `MutationObserver` detects `.error-text` or `[aria-invalid="true"]` inside a `[data-field-id]` wrapper, or on HTML5 `invalid` events / invalid-control `blur`.
  - Server drops events with non-finite/negative `t` or forbidden field keys (`__proto__`, `constructor`, `prototype`).

#### 4. `score:update` (Server -> Client)
Emitted on every valid `telemetry:batch` with the updated Cognitive Load Score and normalized signal parts (`[0, 1]`).
```json
{
  "type": "score:update",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "score": 78,
    "parts": { "V": 1, "H": 0.273, "R": 1, "E": 1 }
  }
}
```
- `score = Math.round(100 * (0.25*V + 0.30*H + 0.25*R + 0.20*E))` (`server/friction/score.js`).
- When `VITE_DEBUG_RECORDER=true`, the frontend calibration recorder stores `{ label, ts, score, V, H, R, E }` locally in memory.

---

### C. DOM Snapshot & AI Redesign Flow

#### 5. `redesign:started` (Server -> Client)
Emitted when sustained friction fires the trigger (`score >= CLS_THRESHOLD` for `>= CLS_SUSTAIN_MS`, outside cooldown). Frontend shows a non-blocking optimization banner without interrupting user typing.
```json
{
  "type": "redesign:started",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "friction": {
      "field": "monthlyIncome",
      "score": 78
    }
  }
}
```
*(Note: `friction.field` is `null` if no single hot field dominated the window.)*

#### 6. `snapshot:request` (Server -> Client)
Requests current form schema and masked state from the client (`timeoutMs = 2000`).
```json
{
  "type": "snapshot:request",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "requestId": "req-9843-abcd",
    "reason": "redesign"
  }
}
```
- `reason`: `"redesign"` (active trigger) or `"prewarm"` (speculative pre-warm when `score >= 0.8 * CLS_THRESHOLD`).

#### 7. `snapshot:response` (Client -> Server)
Returns the static form descriptor and client-masked flattened field values (`frontend/src/lib/formDataBridge.ts`, `server/agent/mask.js`).
```json
{
  "type": "snapshot:response",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "requestId": "req-9843-abcd",
    "schema": {
      "formId": "loan-application-v1",
      "title": "Comprehensive Financial Loan Application",
      "fields": [
        { "id": "firstName", "label": "First Name", "type": "text", "required": true },
        { "id": "dateOfBirth", "label": "Date of Birth", "type": "date", "required": true, "sensitive": true },
        { "id": "ssn", "label": "Social Security Number", "type": "password", "required": true, "sensitive": true },
        {
          "id": "employmentStatus",
          "label": "Employment Status",
          "type": "select",
          "required": true,
          "options": [{ "value": "full-time", "label": "Full-Time Employed" }]
        },
        { "id": "monthlyIncome", "label": "Gross Monthly Income ($)", "type": "number", "required": true, "sensitive": true }
      ],
      "sections": []
    },
    "values": {
      "firstName": "Alex",
      "dateOfBirth": "[MASKED]",
      "ssn": "[MASKED]",
      "employmentStatus": "full-time",
      "monthlyIncome": "[MASKED]"
    }
  }
}
```
- **`schema.fields`**: Flat top-level array of `{ id, label, type, required?, options?, sensitive? }` read by server `schemaHash`, `maskValues`, and LLM prompt builder. (`sections` is also included by the frontend for legacy compatibility.)
- **Client masking (`buildSafeSnapshot`):** Any non-empty value whose field has `sensitive: true` or matches server `SENSITIVE_ID_PATTERNS` (`pan`, `aadhaar`, `ssn`, `account`, `ifsc`, `card`, `cvv`, `password`, `otp`, `passport`, `license`, `iban`, `swift`, `routing`, `tin`, `ein`, `pin`, `secret`, `token`) or client financial/PII patterns (`dateOfBirth`, `monthlyIncome`, `otherIncome`, `*balance*`, `*value*`, `*debt*`) is replaced with `"[MASKED]"` before sending. Unmasked user inputs stay solely in local React state (`useFormState`).
- **Server defense-in-depth:** `resolveSnapshot` checks `pending.sessionId === session.id`; `maskValues` re-masks (`MAX_MASK_DEPTH = 5`, strips `__proto__`/`constructor`/`prototype`); `summarizeValuesForLlm` reduces remaining values to boolean presence flags before prompt construction.

#### 8. `redesign:progress` (Server -> Client, Optional)
Streaming generation progress emitted at most once every `250 ms` during non-prewarm generation (`emitProgress: true`).
```json
{
  "type": "redesign:progress",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "tokens": 420
  }
}
```

#### 9. `redesign:ready` (Server -> Client)
Delivers an AST-validated, Babel-compiled CommonJS React component plus timing telemetry (`server/pipeline/redesign.js`).
```json
{
  "type": "redesign:ready",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "componentId": "fa81e4da6a0038e449aa0ffde6e016240886fffbab39f28938970abb9efd7c45",
    "version": 1,
    "code": "\"use strict\"; Object.defineProperty(exports, \"__esModule\", { value: true }); ...",
    "ms": 680,
    "cached": false,
    "timings": {
      "snapshotMs": 42,
      "generateMs": 610,
      "validateMs": 8,
      "compileMs": 20,
      "totalMs": 680
    }
  }
}
```
- **Frontend routing (`useAIRedesign.ts`):**
  - If `VITE_RENDER_COMPILED_CODE === "true"` and `payload.code` is a non-empty string, renders `DynamicCodeRenderer` (sandboxed `require("react" | "@/ui")`, `ErrorBoundary`, `Suspense`).
  - Otherwise falls back to `payload.instructions` (`DynamicUIInstructionRenderer`) or built-in `SimplifiedLoanWizard`. *(Frontend also accepts legacy `ui:instructions` and `ai:redesign` event names with the same handler.)*

#### 10. `redesign:failed` (Server -> Client)
Emitted when snapshot collection, LLM generation, AST validation, compilation, rate limiting, or circuit breaking fails. Frontend shows a non-blocking toast and leaves the active form editable.
```json
{
  "type": "redesign:failed",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "reason": "snapshot_timeout"
  }
}
```
Implemented `reason` codes (`server/safety/errors.js` `toReason`):
`"snapshot_timeout"` | `"timeout"` | `"llm_error"` | `"invalid"` | `"compile_error"` | `"rate_limited"` | `"unavailable"` | `"error"`.

---

### D. Render Feedback & Submission

#### 11. `render:result` (Client -> Server)
Sent by the frontend **only** when `VITE_RENDER_COMPILED_CODE=true` and `DynamicCodeRenderer` either succeeds in mounting or catches a load/render error.
```json
{
  "type": "render:result",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "ok": false,
    "componentId": "fa81e4da6a0038e449aa0ffde6e016240886fffbab39f28938970abb9efd7c45",
    "error": "TypeError: Cannot read properties of undefined"
  }
}
```
- On `ok: true`: `error` is omitted; server logs `render:ok`.
- On `ok: false`: `error` is truncated client-side to `200` chars; server logs `render:failed` and calls `evictComponent(componentId, cache, session)`. Eviction only succeeds if `session.deliveredComponents.has(componentId)` (session ownership isolation prevents cross-session cache busting).

#### 12. `wizard:submit` (Client -> Server)
Emitted when submitting from the simplified/generated wizard (`DynamicCodeRenderer`, `DynamicUIInstructionRenderer`, or `SimplifiedLoanWizard` via `onSubmit -> submitWizard` in `App.tsx` / `useAIRedesign.ts`) while connected. *(Step 5 of the full multi-step `LoanApplicationForm.tsx` currently triggers a local `alert()` placeholder.)* `payload` is the flattened key-value map of submitted fields.
```json
{
  "type": "wizard:submit",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "firstName": "Alex",
    "monthlyIncome": "5000",
    "loanAmount": "25000"
  }
}
```
- **Server privacy guarantee:** `server/index.js` logs only `{ sessionId, ok: true, fieldCount }` and never logs submitted field values.

#### 13. `submit:ack` (Server -> Client)
Acknowledges receipt of `wizard:submit`. Frontend shows a non-blocking success notice.
```json
{
  "type": "submit:ack",
  "sessionId": "2b8248fa-7f7f-49f6-b70d-becb22d9ac57",
  "payload": {
    "ok": true
  }
}
```
