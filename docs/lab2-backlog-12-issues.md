# طوارئ — Product Backlog (Lab 2)

Twelve backlog items, ready to paste into GitHub Issues.
Format: user story + acceptance criteria + MoSCoW priority.
Create them with the labels `must`, `should`, `could` and `story`.

---

## Issue 1 — تسجيل حساب مواطن
**As a** citizen **I want** to create an account with my phone and email **so that** I can file reports and follow them.
- [ ] Required: full name, phone, email, password, governorate
- [ ] Password is hashed (bcrypt) and never returned by the API
- [ ] Duplicate email or phone returns 409
- [ ] Account is created with role `citizen`
**Priority:** must

## Issue 2 — تسجيل الدخول وإصدار التوكن
**As a** registered user **I want** to sign in and stay signed in **so that** I don't re-enter my credentials every time.
- [ ] Valid credentials return a JWT and the user role
- [ ] Wrong password returns 401 with a generic message
- [ ] `requireAuth` rejects missing or expired tokens on protected routes
**Priority:** must

## Issue 3 — تقديم بلاغ طوارئ
**As a** citizen **I want** to file a report by choosing the emergency type and describing the problem **so that** the right agency receives it.
- [ ] Eight emergency types, each with its own sub-categories
- [ ] Description is required; empty or too short is rejected
- [ ] A report number is generated and shown to the citizen
- [ ] Report is linked to the agency that matches its type
**Priority:** must

## Issue 4 — إرفاق صورة مع البلاغ
**As a** citizen **I want** to attach a photo **so that** the agency understands the situation faster.
- [ ] Accepted: jpg, png; size limit enforced on the client and the server
- [ ] The uploaded file name is shown before sending
- [ ] A report can be sent without a photo
**Priority:** should

## Issue 5 — تحديد موقع الحادث
**As a** citizen **I want** to set the incident location three ways **so that** I can still report when GPS is unavailable.
- [ ] GPS capture fills latitude and longitude
- [ ] Choosing a point on the map fills the same fields
- [ ] Manual entry works with governorate, street and a landmark
- [ ] A report cannot be submitted without a location
**Priority:** must

## Issue 6 — متابعة البلاغ برقمه
**As a** citizen **I want** to track a report by its number **so that** I know what is happening without calling anyone.
- [ ] Search by report number returns the current status and timeline
- [ ] Unknown number returns a clear "not found" message
- [ ] The timeline shows received → under review → in progress → resolved
**Priority:** must

## Issue 7 — طلب مساعدة عاجلة (SOS)
**As a** citizen in immediate danger **I want** one SOS action **so that** several agencies are alerted at once.
- [ ] SOS dispatches to every agency implied by the answers (medical, fire, police, gas, electricity, traffic)
- [ ] SOS reports are always at the critical priority level
- [ ] A tracking screen opens automatically after sending
**Priority:** must

## Issue 8 — إشعارات للبلاغات
**As a** citizen **I want** a notification when my report changes status **so that** I don't have to keep checking.
- [ ] Every status change inserts a notification for the reporter and the followers
- [ ] Citizens can turn status notifications off in their account
- [ ] Unread notifications are counted in the header bell
**Priority:** should

## Issue 9 — لوحة تحكم الجهة
**As an** agency staff member **I want** to see the reports assigned to my agency **so that** I can work through them.
- [ ] Only reports belonging to the staff member's agency are listed
- [ ] Reports are sorted by priority score
- [ ] Filtering by status and type works
**Priority:** must

## Issue 10 — تحديث حالة البلاغ مع إثبات الحل
**As an** agency staff member **I want** to update a report's status **so that** the citizen sees progress.
- [ ] Allowed transitions are enforced; an illegal transition returns 409
- [ ] Moving to "resolved" requires a resolution photo when `REQUIRE_RESOLUTION_PROOF=true`
- [ ] The citizen is notified on every change
**Priority:** must

## Issue 11 — حساب أولوية البلاغ تلقائياً
**As the** system **I want** to score every open report **so that** the most urgent cases are handled first.
- [ ] Score combines severity, number of reporters, location sensitivity, reporter trust and waiting time
- [ ] Weights come from `system_settings`, not from the code
- [ ] Priority is recalculated every 10 minutes and mapped to low/medium/high/critical
**Priority:** should

## Issue 12 — إدارة الجهات وحسابات الموظفين
**As an** administrator **I want** to create agencies and staff accounts **so that** reports reach the right people.
- [ ] Admin-only routes are protected by `requireStaff` + role check
- [ ] An agency has a type, governorate and contact phone
- [ ] Creating a staff account links it to exactly one agency
**Priority:** should

---

## Traceability (Lab 3 scope rule)

| Issue | Use case in the diagram |
|---|---|
| 1, 2 | Register Account / Sign In / Verify Email |
| 3 | File Emergency Report (includes Locate Incident) |
| 4 | Upload Photo (extends File Emergency Report) |
| 5 | Locate Incident |
| 6 | Track Report (Follow Report extends) |
| 7 | Request Urgent Help (SOS) |
| 8 | View Notifications |
| 9 | Review Assigned Reports |
| 10 | Update Report Status (Attach Resolution Proof extends) |
| 11 | Update Report Status |
| 12 | Manage Agencies / Manage Staff Accounts |
