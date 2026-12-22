# Diagrams — طوارئ

كل مخطط هنا مكتوب بصيغة PlantUML (`.puml`)، والصورة الناتجة (`.png`) موجودة بجانبه.

لتعديل أي مخطط: افتحي [PlantUML](https://www.plantuml.com/plantuml/uml/)، والصقي محتوى ملف `.puml`، ثم احفظي الصورة الجديدة.

## Diagrams Overview

| File | Lab | Description |
|---|---|---|
| `01-use-case` | Lab 3 — Modelling I | يوضح الـ 3 Actors (Citizen, Authority Employee, Admin)، حدود النظام، والعلاقات `include` و`extend`. |
| `02-class` | Lab 3 — Modelling I | يوضح 13 Class بالخصائص والعمليات والعلاقات والـ Multiplicities. |
| `03-seq-file-report` | Lab 4 — Modelling II | يوضح خطوات تقديم البلاغ من الفورم حتى إصدار رقم البلاغ، مع `alt` للتحقق الفاشل. |
| `04-seq-resolve-report` | Lab 4 — Modelling II | يوضح تغيير الموظف لحالة البلاغ واشتراط صورة إثبات الحل قبل اعتماد حالة Resolved. |
| `05-state-report` | Lab 4 — Modelling II | يوضح دورة حياة البلاغ: Received → UnderReview → InProgress → Resolved → Closed، مع Rejected وEscalated. |

## Design Rules

- **Use cases represent user goals, not UI steps:** مثل `File Emergency Report` بدلًا من `Press Submit`.
- **Must stories coverage:** كل Must story في الـ Backlog مغطاة بـ Use Case واحدة على الأقل.
- **Single-entity state diagram:** مخطط الحالات يمثل كيانًا واحدًا فقط، وهو Report.
- **Main use cases sequencing:** تم إنشاء Sequence Diagram لكل Use Case رئيسي، وليس لكل دالة برمجية.
