# طوارئ — Clean Code & Refactoring (Lab 6)

Two parts: the smells I found in the code, and the refactoring that was actually applied
with the tests that prove behaviour did not change.

---

## Part 1 — Code smells found

| Smell | Where | Why it hurts |
|---|---|---|
| Magic numbers | `priority.js` — `100`, `20`, `24`, `3600000`, `50`, `100` inline inside the score formula | Nobody can tell what `20` means without reading the comment. Changing the reporter weight means hunting numbers. |
| Cryptic names | `priority.js` — `w`, `loc`, `r` | `w` is a weights map, `loc` is a query result, `r` is a report row. Three-letter names force the reader to play detective. |
| Long method / large file | `routes/staff.js` (576 lines), `routes/reports.js` (534 lines) | Many endpoints in one file; a change to the resolution-proof rule sits next to unrelated queries. |
| Duplicated logic | governorate lists exist twice (`emergency-backend/egypt.js`, `tawari-frontend/src/egypt.js`) | Two copies that must be edited together. |

---

## Part 2 — The refactoring applied: Extract Constant + Rename

**Rule followed:** small steps, verify after every step, never mix with a new feature.
No behaviour changed — only names and constants.

### Before — `emergency-backend/priority.js`

```js
const w = {};
for (const row of settingsRes.rows) w[row.setting_key] = Number(row.setting_value);

const loc = await client.query('SELECT get_location_sensitivity(...) ...');

const severity = r.is_sos ? 100 : r.max_subtype_severity ?? r.base_severity;
const reporters = Math.min(100, r.reporters_count * 20);
const location = loc.rows[0].v || 0;
const trust = r.trust_score ?? 50;
const hoursWaiting = (Date.now() - new Date(r.created_at).getTime()) / 3600000;
const waiting = Math.min(100, (hoursWaiting / 24) * 100);

let score =
  severity  * (w.weight_severity  || 0) +
  reporters * (w.weight_reporters || 0) +
  location  * (w.weight_location  || 0) +
  trust     * (w.weight_trust     || 0) +
  waiting   * (w.weight_waiting   || 0);

score = Math.round(score * 100) / 100;
```

### After

```js
const SCALE_MAX = 100;        // كل عنصر بيتحوّل لمقياس من 0 لـ 100
const REPORTER_POINTS = 20;   // كل مبلّغ إضافي = 20 نقطة (5 مبلغين = الحد الأقصى)
const MAX_WAIT_HOURS = 24;    // وقت الانتظار بيوصل لأقصاه بعد 24 ساعة
const MS_PER_HOUR = 3600000;
const DEFAULT_TRUST = 50;
const ROUND_FACTOR = 100;

const weights = {};
for (const row of settingsRes.rows) weights[row.setting_key] = Number(row.setting_value);

const locationRow = await client.query('SELECT get_location_sensitivity(...) ...');

const severity = r.is_sos ? SCALE_MAX : r.max_subtype_severity ?? r.base_severity;
const reporters = Math.min(SCALE_MAX, r.reporters_count * REPORTER_POINTS);
const location = locationRow.rows[0].v || 0;
const trust = r.trust_score ?? DEFAULT_TRUST;
const hoursWaiting = (Date.now() - new Date(r.created_at).getTime()) / MS_PER_HOUR;
const waiting = Math.min(SCALE_MAX, (hoursWaiting / MAX_WAIT_HOURS) * SCALE_MAX);

let score =
  severity  * (weights.weight_severity  || 0) +
  reporters * (weights.weight_reporters || 0) +
  location  * (weights.weight_location  || 0) +
  trust     * (weights.weight_trust     || 0) +
  waiting   * (weights.weight_waiting   || 0);

score = Math.round(score * ROUND_FACTOR) / ROUND_FACTOR;
```

### Named refactorings used
- **Extract Constant** — six magic numbers became six named constants.
- **Rename** — `w` → `weights`, `loc` → `locationRow`.

### Why behaviour is unchanged
The formula, the order of operations and the rounding are identical; only identifiers changed.
The unit tests in `emergency-backend/test/priority.test.js` cover the level boundaries
(29.99 / 30 / 39.99 / 40 / 49.99 / 50) and pass before and after the change.

---

## Part 3 — Linters

- `tawari-frontend/.oxlintrc.json` configures **oxlint** with `react/rules-of-hooks` as an error.
- `npm run lint` runs it (`"lint": "oxlint"` in `tawari-frontend/package.json`).
- Clean run on the current source.

---

## Part 4 — Refactorings still to do (named, not yet applied)

1. **Extract Method** in `routes/staff.js`: pull the "may this status transition happen?"
   rule into `canTransition(from, to)` so it can be unit-tested without HTTP.
2. **Replace conditional with table** in `sosRules.js → dispatchKeys()`: the six `if`
   branches become a `Map` from hazard id to agency key (the Strategy shape from Lab 5).
3. **Remove duplication** of the governorate list between backend and frontend
   (a shared JSON file, or an endpoint the frontend reads once).
