# AuraGen — Self-Healing Generative UI

AuraGen is a real-time adaptive web form system for financial applications (Infotact Loan Portal). A browser telemetry hook tracks non-invasive interaction friction signals (velocity variance, focus hesitation, rage clicks, inert/error clicks) over WebSockets, computes a Cognitive Load Score (`0–100`), generates and validates a simplified step-by-step React wizard when sustained high friction is detected, and smoothly morphs the UI while keeping all entered form data intact.

---

## Architecture (4 Modules)

1. **Frontend Portal & Telemetry Client (`frontend/`)**
   - Multi-step loan application (`LoanApplicationForm`), client-side friction hook (`useFrictionEngine`), native WebSocket client with `sessionId` tracking and exponential-backoff reconnect (`AuraSocket`), safe DOM snapshot builder & value masker (`formDataBridge`), morph transition (`App.tsx` with `framer-motion`), wizard renderers (`DynamicCodeRenderer`, `DynamicUIInstructionRenderer`, `SimplifiedLoanWizard`), and dev HUD + optional calibration CSV recorder (`CognitiveLoadIndicator`, `useCalibrationRecorder`).
2. **Backend WebSocket Gateway & Friction Engine (`server/index.js`, `server/friction/`)**
   - Express HTTP (`GET /health`) + hardened `ws` server (Origin allowlist, 64 KB `maxPayload`, 100 msg/s per-socket flood cutoff, 500 session limit, 30 s ping/pong heartbeat).
   - 10-second sliding window (`sessionWindow.js`), normalized Cognitive Load Score (`score.js`: weights `V=0.25`, `H=0.30`, `R=0.25`, `E=0.20`), and hysteresis/cooldown trigger (`trigger.js`).
3. **Privacy Guard, Code-Gen Pipeline & AST Sandbox (`server/agent/`, `server/ast/`, `server/pipeline/`, `server/cache/`)**
   - Two-stage PII/injection shield (`mask.js`: pattern + schema masking, value minimization via `summarizeValuesForLlm`) and async `snapshot:request`/`snapshot:response` coordinator (`snapshot.js`, 2,000 ms timeout).
   - LangChain streaming generator (`chain.js` using `gpt-4o` or deterministic offline `mockComponent.js`), AST security validator (`ast/validate.js`), Babel CommonJS compiler (`ast/compile.js`), single-flight SHA-256 component cache (`cache.js`), and speculative pre-warming (`prewarmRedesign`).
4. **Safety Controls, Unit Suite & Simulation Scripts (`server/safety/`, `server/tests/`, `scripts/`)**
   - Circuit breaker (`breaker.js`), per-session and global LLM rate limiters (`rateLimit.js`), structured privacy-safe logger (`logger.js`), custom typed error mapping (`errors.js`), 9 Jest test suites (`server/tests/`), E2E WebSocket simulator (`scripts/simulate.js`), generation audit (`scripts/gen-audit.js`), and latency benchmark (`scripts/latency.js`).

---

## How to Run Backend & Frontend

### Prerequisites
- Node.js `>= 20.0.0`
- Root and frontend dependencies installed (`npm install`)

### 1. Configure Environment Variables

Root `.env` (see variables below) for the backend:
```env
PORT=4000
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173
MOCK_LLM=true
# Required only when MOCK_LLM=false (never commit real keys):
# OPENAI_API_KEY=<your-openai-api-key>
```

Frontend `frontend/.env` (optional; see [frontend/.env.example](frontend/.env.example)):
```env
VITE_WS_URL=ws://localhost:4000
VITE_RENDER_COMPILED_CODE=false
VITE_DEBUG_RECORDER=false
```

### 2. Start the Backend Server (from repo root)
```bash
npm install
npm run dev
```
- Starts HTTP (`/health`) + WebSocket server on `http://localhost:4000` (`ws://localhost:4000`).

### 3. Start the Frontend App (in a second terminal)
```bash
cd frontend
npm install
npm run dev
```
- Starts Vite on `http://localhost:5173`.

---

## Environment Variables Reference

### Backend (`server/config.js`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | HTTP and WebSocket listen port. |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated allowed WebSocket `Origin` headers (include `http://localhost:5173` for Vite dev). |
| `MOCK_LLM` | `false` | When `true` or `1`, skips OpenAI calls and uses `server/agent/mockComponent.js`. |
| `OPENAI_API_KEY` | `""` | OpenAI API key; required at startup when `MOCK_LLM` is disabled. Keep out of Git. |
| `CLS_THRESHOLD` | `70` | Cognitive Load Score threshold (`0–100`) to enter trigger `RISING` state. |
| `CLS_SUSTAIN_MS` | `3000` | Milliseconds score must remain `>= CLS_THRESHOLD` before firing redesign. |
| `REDESIGN_COOLDOWN_MS` | `60000` | Minimum milliseconds between redesign fires per session. |
| `CACHE_TTL_SECONDS` | `3600` | TTL (seconds) for cached compiled components. |
| `LLM_TIMEOUT_MS` | `8000` | Maximum milliseconds to wait for LLM completion. |
| `MAX_OUTPUT_TOKENS` | `1200` | Maximum output token limit for generated React code. |
| `PREWARM_ENABLED` | `true` | Enables speculative pre-warming when score `>= 0.8 * CLS_THRESHOLD`. Set `false` to disable. |

### Frontend (`frontend/.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `VITE_WS_URL` | `ws://localhost:4000` | WebSocket server URL (`VITE_SOCKET_URL` also supported). |
| `VITE_RENDER_COMPILED_CODE` | `false` | Set `true` to execute compiled server CommonJS code inside `DynamicCodeRenderer`. |
| `VITE_DEBUG_RECORDER` | `false` | Set `true` to enable in-memory `score:update` recording and `Download CSV` in the debug HUD. |

---

## Tests & Simulators

### Current Test Count
- **Backend (`npm test`):** **140 passed tests** across **9 Jest suites** (`agent`, `cache`, `compile`, `errors`, `redesign`, `score`, `security`, `trigger`, `validate`).
- **Frontend verification (`cd frontend`):** `npx tsc --noEmit`, `npm run lint`, `npm run build`, and `npm run check:snapshot` (`scripts/verifySnapshot.mjs`) pass cleanly; automated frontend unit/E2E suite count: `0` (verified via Playwright Chromium).

### Run Verification Commands
```bash
# Backend unit & security test suite (from repo root)
npm test

# Frontend typecheck, lint, build, and snapshot masking verification (from frontend/)
cd frontend
npx tsc --noEmit
npm run lint
npm run build
npm run check:snapshot
```

### Run Simulators & Benchmarks (from repo root)
Start the backend first (`npm run dev`), or use `verify-simulators.js` / `latency.js --spawn` to launch an isolated backend automatically:
```bash
npm run sim:calm       # 20s calm session — expects no redesign
npm run sim:confused   # 15s confused session — expects redesign:started then redesign:ready
npm run sim:broken     # Delayed snapshot (>3s) — expects redesign:failed (snapshot_timeout)
npm run sim:twice      # Two confused runs with cooldown — verifies warm cache hit

node scripts/verify-simulators.js  # Spawns backend (MOCK_LLM=true) and runs all 4 simulator modes
node scripts/gen-audit.js          # 20 iterations of generate() + AST validate()
npm run bench:latency              # 20-run cold vs warm latency benchmark
node scripts/latency.js --spawn    # Same benchmark against an isolated spawned server
```

---

## Known Limitations

- **Compiled-code rendering is behind a feature flag:** `VITE_RENDER_COMPILED_CODE` defaults to `"false"`. By default, even when `redesign:ready` delivers compiled CommonJS code (`payload.code`), the frontend uses the local `SimplifiedLoanWizard` / `DynamicUIInstructionRenderer` fallback instead of running compiled code in `DynamicCodeRenderer` (and does not emit `render:result`).
- **Default simplified wizard field scope:** When `SimplifiedLoanWizard` renders, only focused fields (`fullName`, `email`, `monthlyIncome`, `employmentStatus`, `loanAmount`, `purpose`) are shown on its steps; fields such as `dateOfBirth` and `ssn` are omitted from the wizard view (though preserved in local form state if the user returns to the full form).
- **Native disabled button clicks:** Browsers (including Chromium) suppress DOM `click` events on native `<button disabled>` elements (such as `Submit Application ✓` when checkboxes are unchecked), so `document.addEventListener('click', ...)` in `useFrictionEngine` does not capture clicks on disabled `<button>` elements.
- **Sliding window & steady circle speed:** `sessionWindow.js` uses a fixed 10 s window (`spanMs = 10000`), pruning focus/move events older than 10 s; `score.js` measures velocity *variance* (`stddev`), so constant-speed mouse circles yield low `V` unless speed alternates abruptly.

### Measured Results (`MOCK_LLM` vs. Real `gpt-4o`)

- **With `MOCK_LLM=true`:**
  - Jest test suite: **140 / 140 passing** across 9 suites.
  - `node scripts/gen-audit.js`: **20 / 20** valid & AST-passed (`100%` pass rate, `0` markdown fences, avg **`309 ms`**).
  - `node scripts/verify-simulators.js`: **4 / 4 modes passed** (`confused`, `broken`, `twice`, `calm`; calm peak CLS `10 / 100` over `39` updates).
  - `node scripts/latency.js --spawn` (`20` runs, `PREWARM_ENABLED=true`): warm-cache redesign `min 0 ms / median 1 ms / p95 1 ms`; background pre-warm cold build `463 ms` (`snapshot 1 ms`, `generate 302 ms`, `validate 20 ms`, `compile 139 ms`; `1` codegen invocation).
  - Live browser & WebSocket verification (`http://localhost:5173` + `ws://localhost:4000`): verified `session:start` -> `session:ready`, `~500 ms` `telemetry:batch` with zero typed text leaked, masked `snapshot:response`, `score:update` -> `redesign:started` -> `redesign:ready` (`cached: true`), Framer Motion morph + `prefers-reduced-motion` fade, calibration CSV export (`VITE_DEBUG_RECORDER=true`), and offline usability + WebSocket auto-reconnect.
- **With live `gpt-4o` (`MOCK_LLM=false`):**
  - Valid component rate (`gen-audit.js`): `TBD`
  - AST policy pass rate: `TBD`
  - Cold-cache latency (`min / median / p95`): `TBD`
  - Warm-cache latency (`min / median / p95`): `TBD`

---

## Future Work (Production Readiness Checklist)

- **WebSocket token authentication:** Issue signed short-lived session/auth tokens and validate them on upgrade rather than relying solely on the HTTP `Origin` allowlist.
- **Per-IP rate limiting:** Enforce per-IP connection and request rate limits (HTTP + WebSocket handshake) upstream or in Node in addition to the existing per-socket `100 msg/s` and per-session redesign limits.
- **TLS and HTTP security headers:** Serve production traffic exclusively over `https://` and `wss://`, and add CSP, HSTS, `X-Content-Type-Options`, and strict frame protections.
- **Forbid `MOCK_LLM` in production:** Reject `MOCK_LLM=true` at startup when `NODE_ENV=production` so mock components can never be served in live environments.
- **Snapshot depth and structural limits:** Enforce explicit schema depth/node-count limits when accepting incoming `snapshot:response.schema` payloads (complementing `MAX_MESSAGE_BYTES = 64 KB` and `MAX_MASK_DEPTH = 5` on `values`).
