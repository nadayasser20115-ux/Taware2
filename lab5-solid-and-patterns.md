# طوارئ — SOLID & Design Patterns (Lab 5)

Every item below points at a file that already exists in the repository.
The rule from the lab: justify each pattern by the problem it solves, not by its name.

---

## 1. Single Responsibility (SRP)

**Where:** `emergency-backend/`
- `db.js` — owns the database pool and nothing else.
- `notify.js` — owns "who gets notified about a report".
- `priority.js` — owns the priority score.
- `middleware/requireAuth.js`, `middleware/requireStaff.js`, `middleware/rateLimit.js` — each guards one concern.
- `routes/*.js` — one router per domain: auth, reports, sos, staff, admin, notifications, support, feedback, account, agencies.

**Problem it solves:** before this split, a status change meant editing one large file where authentication, SQL and notification text were mixed. A change to the notification wording could break the SQL next to it.

**One reason to change per file:** a change in how notifications work touches `notify.js` only; a change in the database touches `db.js` only.

---

## 2. Open/Closed (OCP)

**Where:** `tawari-frontend/src/agencyMeta.js`

```js
export const AGENCY_META = [
  { key: 'medical',     color: '#ef4444', img: medical, match: /اسعاف|طبي/ },
  { key: 'gas',         color: '#eab308', img: gas,     match: /غاز/ },
  ...
]
```

Adding a ninth emergency service means **adding one row**, not editing an `if/else` chain in three components. The rendering code stays closed; the table is open for extension.

**Same idea:** `emergency-backend/egypt.js` and `tawari-frontend/src/egypt.js` hold the governorate list as data, not as branches.

---

## 3. Dependency Inversion (DIP)

**Where:** `emergency-backend/priority.js`

```js
async function recalcPriority(client, reportId) { ... }
async function refreshAllPriorities(db) { ... }
```

The scoring logic never imports `db.js` and never creates a pool. It receives the connection it must use. That is why the scoring function can be called inside a transaction from a route, or from the 10-minute timer in `server.js`, without changing a line.

**Where else:** `requireAuth` receives `req/res/next` from Express and reads the secret from the environment instead of hard-coding it.

---

## 4. Observer

**Where:** the notification flow.
- **Subject:** `reports` — every status change is an event.
- **Publisher:** `notify.js → notifyReport(client, reportId, title, body)`.
- **Observers:** every row in `notifications` for the reporter and for `report_followers`.
- **Consumers:** `NotificationBell.jsx`, `NotificationsPage.jsx`, `AlertSounds.jsx`.

The report code does not know who is listening, or how many. A citizen who follows a report is subscribed automatically; one who turns notifications off (`users.notify_status_updates = false`) is skipped by the same `INSERT ... SELECT`.

**Problem it solves:** without it, every status route would need its own list of recipients — and adding "followers" later would mean editing every route.

---

## 5. Strategy

**Where:** `emergency-backend/priority.js`

The five weights are read from `system_settings` at run time:

```js
severity * (w.weight_severity || 0) + reporters * (w.weight_reporters || 0) + ...
```

The scoring algorithm is selected by configuration, not compiled into the code: change the weights in the database and the ranking changes without a redeploy. This is Strategy at the level of parameters rather than subclasses — the same intent the lab shows with `PaymentStrategy`.

**Candidate for a full Strategy refactor (honest note):** `tawari-frontend/src/sosRules.js → dispatchKeys()` currently maps hazards to agencies with a chain of `if` statements. A `Map` from hazard to agency key, or one class per hazard, would be the textbook version. It is small enough today (6 branches) that the chain is still readable; it is listed as a refactoring candidate in `lab6-clean-code-refactoring.md`.

---

## 6. Interface Segregation

**Where:** the middleware layer.
`requireAuth` only guarantees "a valid token". `requireStaff` only guarantees "a staff role". A route that needs both composes them; a public route takes neither. No route is forced to depend on a contract it does not use.

---

## 7. Liskov Substitution

The three roles (`citizen`, `staff`, `admin`) are values of one `role` column rather than subclasses, so the substitutability rule is enforced by `requireStaff` + role checks instead of inheritance. This is a deliberate choice: a subclass hierarchy would have forced `Admin` to inherit `Citizen` operations it must not perform.

---

## Summary table

| Principle / pattern | File | What it buys |
|---|---|---|
| SRP | `db.js`, `notify.js`, `priority.js`, `middleware/*`, `routes/*` | one reason to change per file |
| OCP | `agencyMeta.js`, `egypt.js` | new service = new data row |
| DIP | `priority.js`, `requireAuth.js` | logic testable without a real DB |
| Observer | `notify.js` + `notifications` + `NotificationBell` | one publish, many listeners |
| Strategy | `system_settings` weights in `priority.js` | ranking changes without a redeploy |
| ISP | `requireAuth` / `requireStaff` | compose only the guards you need |
