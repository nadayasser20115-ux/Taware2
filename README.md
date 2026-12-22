# طوارئ — منصة الإبلاغ عن الطوارئ في مصر

## المشكلة
في الطوارئ الناس بتتصل بجهة واحدة، وكثير بيدقوا رقم غلط أو ميعرفوش مين المسؤول عن حاجة زي تسريب غاز أو عمود كهرباء واقع. مفيش مكان واحد يبلّغوا منه، ومفيش طريقة يعرفوا البلاغ وصل ولا لأ.

## الحل
منصة ويب واحدة. المواطن يختار نوع الطوارئ، يحدد مكانه، ويبعت بلاغ في أقل من دقيقة — البلاغ يروح للجهة المختصة، ويتابع حالته برقم بلاغ.

## المزايا
- **٨ أنواع طوارئ** في مكان واحد: طبي، غاز، كهرباء، مياه، مرور، شرطة، مطافي، مجلس مدينة — وكل نوع ليه تصنيفات فرعية.
- **تحديد الموقع** بثلاث طرق: GPS، اختيار من الخريطة، أو إدخال يدوي (محافظة + شارع + علامة مميزة).
- **طلب مساعدة عاجلة (SOS)** بيوزّع البلاغ على كل الجهات اللي الموقف بيحتاجها مرة واحدة.
- **متابعة البلاغ** برقمه: تم الاستلام ← قيد المراجعة ← جارٍ المعالجة ← تم الحل.
- **إشعارات** لكل تغيير في حالة البلاغ، مع إمكانية إيقافها.
- **لوحة تحكم للجهة**: البلاغات مرتبة حسب الأولوية، مع صورة إثبات الحل قبل إغلاق البلاغ.
- **حساب أولوية تلقائي** لكل بلاغ من الخطورة وعدد المبلّغين وحساسية الموقع ووقت الانتظار.

## التقنيات
| الطبقة | المستخدم |
|---|---|
| الواجهة | React 19 + Vite + React Router + Leaflet |
| الخلفية | Node.js + Express 5 |
| قاعدة البيانات | PostgreSQL |
| المصادقة | JWT + bcrypt |
| الجودة | oxlint + node:test |

## هيكل المشروع
```
emergency-backend/    Express API — routes, middleware, migrations
tawari-frontend/      React + Vite — pages, components, assets
docs/                 توثيق هندسة البرمجيات (backlog، SOLID، refactoring)
diagrams/             مخططات UML بصيغة PlantUML + الصور الناتجة
```

## التشغيل
```bash
cd emergency-backend && npm install      # ثم انسخي .env.example إلى .env
cd ../tawari-frontend && npm install
cd .. && ./start-all.ps1                 # Backend: 3000 — Frontend: 5173
```

## الاختبارات
```bash
cd emergency-backend && npm test         # 5 tests
cd ../tawari-frontend && npm test        # 11 tests
```

## وثائق هندسة البرمجيات
- [docs/lab2-backlog-12-issues.md](docs/lab2-backlog-12-issues.md) — الـ backlog وعلاقته بالـ use cases
- [docs/lab5-solid-and-patterns.md](docs/lab5-solid-and-patterns.md) — SOLID والـ patterns في الكود
- [docs/lab6-clean-code-refactoring.md](docs/lab6-clean-code-refactoring.md) — الـ code smells والـ refactoring
- [diagrams/](diagrams/) — Use case، Class، Sequence، State

> ملاحظة: النموذج الحالي بيولّد رقم بلاغ ويعرضه على الشاشة، لكنه مش بيبعت البلاغ فعلياً لأي جهة — النسخة دي للعرض والتقييم.
