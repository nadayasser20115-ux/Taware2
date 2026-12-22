# Diagrams — طوارئ

كل مخطط هنا مكتوب بصيغة PlantUML (`.puml`)، والصورة الناتجة (`.png`) جنبه.
عشان تعدّلي أي مخطط: افتحي [plantuml.com](https://www.plantuml.com/plantuml/uml/)، الصقي محتوى الـ `.puml`، خدي الصورة الجديدة.

| الملف | اللاب | بيوضّح إيه |
|---|---|---|
| `01-use-case` | Lab 3 — Modelling I | الـ actors التلاتة (مواطن، موظف جهة، أدمن)، حدود النظام، والـ `include` / `extend` |
| `02-class` | Lab 3 — Modelling I | ١٣ كلاس بالخصائص والعمليات والـ multiplicities (مثلاً مواطن واحد ← بلاغات كتير) |
| `03-seq-file-report` | Lab 4 — Modelling II | مسار تقديم البلاغ من الفورم لحد رقم البلاغ، مع `alt` للتحقق الفاشل |
| `04-seq-resolve-report` | Lab 4 — Modelling II | الموظف بيغيّر الحالة، وشرط صورة إثبات الحل قبل «تم الحل» |
| `05-state-report` | Lab 4 — Modelling II | دورة حياة البلاغ: Received ← UnderReview ← InProgress ← Resolved ← Closed، مع Rejected وEscalated |

## قواعد اتبعتت

- **Use cases أهداف مش خطوات واجهة** — «File Emergency Report» مش «Press Submit».
- **كل Must story من الـ backlog متغطية بـ use case واحد على الأقل** (الجدول في `docs/lab2-backlog-12-issues.md`).
- **State diagram لكيان واحد بس** — البلاغ، لأنه هو اللي حالته بتتغير فعلاً.
- **Sequence diagram لكل use case رئيسي**، مش لكل دالة.
