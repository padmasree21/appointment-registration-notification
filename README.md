# Appointment Registration & Notification System

**Live demo:** https://appointment-registration-notification.onrender.com · Display screen: https://appointment-registration-notification.onrender.com/display
(Hosted on Render's free plan: the first load can take about 50 seconds while the server wakes up.)

A small clinic queue system with two interfaces:

- **Registration / Doctor desk** (`/`): register a patient (name + mobile), get an appointment number, see all appointments, call a patient, and change the status (Waiting → Called → Completed).
- **Display screen** (`/display`): shows the patient being called (number + name + status), updates instantly when the doctor calls someone, plays a chime plus a spoken announcement, and shows an **estimated waiting time** for the people next in line.

The backend is Node.js. Data is stored in a JSON file. Three KeshavSoft libraries do the heavy lifting, each driven by JSON:

- the **CRUD API is generated** from `input/api.json` by `json-api-builder-create-endpoints`
- the **UI is rendered** from JSON specs by `@keshavsoft/json-to-dom`
- the **user events are wired** from `*.bindings.json` files by `dom-primitive-bindings`

| Registration / Doctor desk | Display screen |
|---|---|
| ![Registration and doctor interface](docs/screenshots/registration-doctor.png) | ![Display interface](docs/screenshots/display.png) |

---

## Quick start

Requirements: Node.js 20 or newer, npm.

```bash
git clone <this-repo-url>
cd appointment-registration-notification
npm install
npm start
```

Then open:

- Registration / Doctor desk: **http://localhost:3000/**
- Display screen: **http://localhost:3000/display** (open it in a second window or on another device; you can open several)

On the display, click **Enable sound** once. Browsers block audio until the user interacts with the page.

Other commands:

```bash
npm test                              # 15 tests: queue rules + full API flow against the JSON file
npm run generate                      # regenerate the CRUD API from input/api.json (keeps saved data)
node scripts/generate-api.js --reset-data   # regenerate and clear all appointments
PORT=4000 npm start                   # run on another port
```

---

## KeshavSoft libraries used

| Package / repo | Used for | Where |
|---|---|---|
| [`json-api-builder-create-endpoints`](https://github.com/keshavsoft/json-api-builder-create-endpoints) (npm) | **CRUD on the JSON file.** Reads `input/api.json` and generates the Hono routes plus one handler per operation (list, create, read, update, delete) that read and write `data/appointments.json`. | `scripts/generate-api.js` → `generated/api/v1/appointments/` |
| [`@keshavsoft/json-to-dom`](https://github.com/keshavsoft/json-to-dom) (npm) | **UI rendering.** The registration form, appointment table, status chips, "Now serving" card and the whole display screen are JSON specs that `jsonToDom()` turns into DOM. | `public/js/*.js` |
| [`dom-primitive-bindings`](https://github.com/keshavsoft/dom-primitive-bindings) (npm) | **Event wiring.** `desk.bindings.json` and `display.bindings.json` list `{ event, selector, action }`; the library attaches one listener per event type to the page and calls the named action with the matched element. No `addEventListener` calls for UI events in my code. I use its **v7** API (`src/v7`), the "3-file standard" in its README, because the current default v9 no longer takes a `selector`. | `public/js/*.bindings.json`, `bindFromJson()` in `shared.js` |
| [`@keshavsoft/json-to-tag`](https://github.com/keshavsoft/json-to-tag), [`spec-to-dom`](https://github.com/keshavsoft/spec-to-dom), [`json-traversal`](https://www.npmjs.com/package/json-traversal) | Pulled in by `json-to-dom`: they build the elements and mount them into a container by id. | loaded in the browser through an import map |
| [`json-api-builder-orchestrator`](https://github.com/keshavsoft/json-api-builder-orchestrator) (repo) | Studied for the `api.json` format (its `samples/input/api.json`) and the stage order. Not used directly; see [Debugging notes](#debugging-notes). | - |

I also tried [`json-renderers-build-table`](https://github.com/keshavsoft/json-renderers-build-table) for the appointments table. It renders plain text cells from `columns` + `data`, but each row here needs a status dropdown and action buttons. Bending it to do that would have made the code harder to follow, so the table stays a `json-to-dom` spec.

Repositories I looked through: `JsonApi`, `json-renderers-build-table`, `dom-primitive-bindings`, `json-api-builder-orchestrator`, `json-api-builder-create-endpoints`, `json-api-builder-create-app`, `json-api-builder-insert-content`, `json-api-builder-alter-content`, `json-to-dom`, `json-to-tag`, `spec-to-dom`. I deliberately did **not** use `appointment-notifier-v1`, because the rules say not to use a ready-made appointment application.

### Additional dependencies (and why)

| Package | Why it is needed |
|---|---|
| `hono`, `@hono/node-server` | The code generated by `json-api-builder-create-endpoints` is written for Hono (`import { Hono } from "hono"`), so the server has to be a Hono app. I used the same major versions that KeshavSoft's orchestrator writes into generated apps (`hono ^4`, `@hono/node-server ^1`). `@hono/node-server` also serves the static pages. |
| `ws` | WebSocket server for real-time updates (bonus feature). Node.js has a built-in WebSocket *client* but no *server*, so this small, dependency-free package is needed. I found no KeshavSoft package for real-time communication. |

No frontend framework or CSS framework is used: plain HTML, CSS and ES modules.

---

## Architecture

```
 input/api.json  ──(npm run generate: KeshavSoft json-api-builder-create-endpoints)──►  generated/api/v1/appointments/
 (resource + endpoints)                                                                    end-points.js   (Hono router)
                                                                                           handlers/list|create|read|update|delete.js
                                                                                           ↕ reads / writes
                                                                                         generated/data/appointments.json

 Browser                               Node.js (server/)
 ───────                               ─────────────────
 Doctor desk  ── REST ──────────────►  /api/v1/appointments/*  → generated CRUD   (+ small guard: valid statuses only)
   desk.js                             /api/v1/queue/register  ─┐
                                       /api/v1/queue/:id/call   ├─ queue rules (server/queue.js); they read/write
                                       /api/v1/queue/call-next  │  ONLY through the generated CRUD routes
 Display      ── REST ──────────────►  /api/v1/queue/display  ─┘
   display.js
        ▲                              ws://host/ws  (server/events.js)
        └──────── WebSocket push ◄──── broadcast after every change: registered / called / changed
```

**How a call flows:**
1. The doctor clicks **Call** (or **Call next**). The browser sends `POST /api/v1/queue/:id/call`.
2. The server reads the list through the generated `GET` route. It marks the previously called patient as **Completed**, then sets this one to **Called** with `calledAt` and `callCount`. Both writes go through the generated `PUT` route, so they land in the JSON file.
3. The server sends `{ type: "called" }` to every open WebSocket.
4. Every display re-fetches `/api/v1/queue/display`. When it sees a *new* call (a different `id` + `calledAt`), it flashes, plays a chime and announces the number and name.

**How the waiting time is estimated** (`waitEstimates()` in `server/queue.js`):
- The typical consultation length is the **median** of the last 10 finished consultations (called → completed). The median is used so one very long visit doesn't throw off everyone's estimate. Until any consultation has finished, it uses **8 minutes**, which is an assumption, not measured data.
- A waiting patient's estimate = (people ahead of them, counting the patient with the doctor now) × typical length.
- It is computed on every request and never stored, because it changes every time the queue moves.

**Design decisions:**
- **The generated CRUD is the only code that touches `appointments.json`.** My server code adds the business rules (numbering, "only one patient called at a time", validation) on top of it, by calling the generated routes in-process with `app.request()`.
- **Numbers are issued on the server**, never in the browser, as `A-001`, `A-002`, … and restart each day. A small `counters.json` remembers the last number issued today, so a number is never reused, even if the newest appointment is deleted.
- **Writes are serialized.** The generated handlers read the whole file, change it and write it back. Queue operations run one at a time through a promise chain, so two registrations in the same instant can't get the same number or overwrite each other. There's a test for this.
- **WebSocket messages only say *that* something changed;** pages then re-read the state over REST. A missed message (for example during a reconnect) can't leave a screen showing old data, and every page reloads its state when it reconnects.
- **UI as data:** each screen is built from JSON specs (`{ tagName, classList, textContent, attributes, children }`) rendered by `json-to-dom`. Values are set as text and attributes, never as HTML strings, so patient names can't inject markup.

### Project structure

```
input/
  api.json                  resource + endpoint spec (input to the KeshavSoft generator)
  data/appointments.json    seed data ([])
scripts/generate-api.js     runs json-api-builder-create-endpoints, keeps existing data
generated/                  OUTPUT of the generator (committed so it can be reviewed; not hand-edited)
  api/v1/appointments/end-points.js, handlers/*.js
  data/                     runtime JSON files (git-ignored, created on first start)
server/
  index.js                  starts HTTP + WebSocket on one port
  app.js                    Hono app: generated CRUD + queue routes + static files
  queue.js                  pure queue rules: numbering, validation, current / next / display state
  events.js                 WebSocket broadcast + heartbeat
public/
  index.html, js/desk.js    Registration / Doctor interface
  display.html, js/display.js  Display interface (sound, announcement, flash)
  js/desk.bindings.json     which event + selector runs which action (dom-primitive-bindings)
  js/display.bindings.json
  js/shared.js              json-to-dom render helper, bindings loader, fetch helper, WebSocket reconnect
  css/app.css
tests/                      node:test: queue.test.js (rules), api.test.js (full HTTP flow + JSON file)
```

### API

| Method | Path | Source | Purpose |
|---|---|---|---|
| GET | `/api/v1/appointments` | generated | list all appointments |
| GET | `/api/v1/appointments/:id` | generated | one appointment |
| PUT | `/api/v1/appointments/:id` | generated (+ guard) | update, e.g. `{ "status": "Completed" }`. Only `Waiting` / `Completed`; calling uses the queue route |
| DELETE | `/api/v1/appointments/:id` | generated | delete |
| POST | `/api/v1/queue/register` | custom | `{ name, mobile }` → validates, assigns the number, creates through the generated POST; the response also has `ahead` and `estimatedWaitMinutes` |
| POST | `/api/v1/queue/:id/call` | custom | call / recall a patient |
| POST | `/api/v1/queue/call-next` | custom | call the earliest waiting patient |
| GET | `/api/v1/queue/display` | custom | `{ current, upNext, recent, counts, estimates, avgConsultMinutes, screens }` for the display and the desk |
| WS | `/ws` | custom | push events: `hello`, `registered`, `called`, `changed` |

Appointment record saved in `generated/data/appointments.json`:

```json
{
  "id": "20261212-mxjegcn2",
  "appointmentNo": "A-003",
  "day": "2026-12-12",
  "name": "Meera Nair",
  "mobile": "8123456789",
  "status": "Called",
  "registeredAt": "2026-12-12T03:51:22.045Z",
  "calledAt": "2026-12-12T03:58:10.311Z",
  "completedAt": null,
  "callCount": 1
}
```

Validation: the name must be 2–60 letters (spaces, `.`, `'`, `-` allowed). The mobile must be a 10-digit Indian number starting with 6–9; `+91`, a leading `0` and spaces are accepted and cleaned.

---

## Features checklist

**Registration / Doctor interface**
- [x] Register a patient with name and mobile (with inline validation errors)
- [x] Generate an appointment number (`A-001`…, daily, never reused)
- [x] Save appointment details in a JSON file (through the KeshavSoft-generated CRUD)
- [x] Display registered appointments: filter by status, search, counts
- [x] Call an appointment with a button, plus **Call next**
- [x] Update status: Waiting / Called / Completed (dropdown, **Done**, **Recall**), and delete

**Display interface**
- [x] Show the currently called appointment: patient name and appointment number
- [x] Update immediately when the doctor calls someone
- [x] Show the latest status, plus "Up next" and "Recently completed"
- [x] Estimated waiting time for each waiting patient (also on the registration ticket and in the desk list)
- [x] Notification sound when a new appointment is called (bonus)

**Optional bonus features**
- [x] WebSocket-based real-time updates (with automatic reconnect)
- [x] Audio announcements (Web Speech API: "Appointment number A, 3. Meera Nair, please proceed to the doctor.")
- [x] Multiple display screens (each one is a WebSocket client; all update together)
- [x] Recovery of the current appointment after a browser refresh (state is reloaded from the server; no sound is replayed on reload)

---

## Debugging notes

- **The published `json-api-builder-orchestrator` CLI fails** with `SyntaxError: The requested module 'json-api-builder-create-files' does not provide an export named 'createFiles'`. The latest `json-api-builder-create-files` only has a *default* export, while the orchestrator imports a *named* one. The full 8-stage pipeline also expects `tree.json` and ESTree templates. Stage 06 (`json-api-builder-create-endpoints`) already generates the complete CRUD API from `api.json`, so I call that stage directly. The fix upstream is a one-line import change in the orchestrator (`import createFiles from ...`).
- **The generator overwrites the data file** each time it runs (it copies `input/data/appointments.json` over the output). `scripts/generate-api.js` saves the existing appointments before generating and puts them back afterwards, so regenerating never loses data. `--reset-data` clears them on purpose.
- **A deleted appointment's number could be reused.** My first version computed "highest number in the file + 1", and a test caught that deleting the newest appointment brought its number back. I fixed it with `counters.json`.
- **A mobile number typed as `+91 91234 56789` was cut off** by the input's `maxlength` before validation ran, which I found during browser testing. The limit is now 16 characters.

## Testing

```bash
npm test
```

- `tests/queue.test.js`: numbering (daily restart, no reuse after delete), validation, current/next/display state, typical consultation length (median, default, ignoring 0-minute visits) and wait estimates.
- `tests/api.test.js`: runs the real app in-process against the real JSON file (backed up and restored). It covers registering, rejecting invalid input, 3 simultaneous registrations getting unique numbers, call / call-next (only one patient called at a time), status updates through the generated route (invalid status → 422), delete + 404, and that a deleted number is not reused.

I also tested by hand in Chrome: the desk and two display windows at once, refreshing the display, restarting the server while pages were open (they reconnect and reload), and a 390 px mobile width.

## Limitations

- A JSON file suits a single clinic desk. With many writers, a database (or the file behind a single queue process, as here) would be the next step.
- There is no login: anyone on the network who opens `/` can register and call patients.
- Speech uses the browser's built-in voices, so the voice differs by OS and browser.
