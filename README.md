# تحويل التستنج لـ Vitest + React Testing Library

## الملفات ووجهتها

| الملف في الحزمة | مكانه في مشروعك |
|---|---|
| `tawari-frontend/package.json` | `tawari-frontend/package.json` (استبدال) |
| `tawari-frontend/vite.config.js` | `tawari-frontend/vite.config.js` (استبدال) |
| `tawari-frontend/src/test-setup.js` | `tawari-frontend/src/test-setup.js` (جديد) |
| `tawari-frontend/src/sosRules.test.js` | `tawari-frontend/src/sosRules.test.js` (استبدال) |
| `tawari-frontend/src/components/Modal.test.jsx` | `tawari-frontend/src/components/Modal.test.jsx` (جديد) |
| `.github/workflows/test.yml` | `.github/workflows/test.yml` (استبدال) |

## الخطوات

```powershell
cd tawari-frontend
npm install          # بينزّل vitest و React Testing Library و jsdom، وبيحدّث package-lock.json
npm test             # المفروض 17 تست يعدّوا
```

بعدين ارفعي: `package.json` و `package-lock.json` و `vite.config.js` و `src/test-setup.js` و `src/sosRules.test.js` و `src/components/Modal.test.jsx` و `.github/workflows/test.yml`.

```powershell
cd ..
git add -A
git commit -m "test: move to Vitest with React Testing Library and add Modal component tests"
git push
```

## إيه اللي بقى موجود

- **Vitest** كـ test runner، شغال جوه Vite بنفس الإعداد.
- **jsdom** كبيئة متصفح وهمي في التيرمنال.
- **React Testing Library** لاختبار المكوّنات.
- **17 تست**: 11 على منطق `dispatchKeys` (نقلناها من node:test لـ Vitest)، و6 على مكوّن `Modal` (يظهر العنوان والمحتوى، بيتقفل بالزرار، بيتقفل بالضغط برا، مش بيتقفل بالضغط جوه، ومفيش زرار إغلاق لو مفيش onClose).
- كل تست مكتوب Arrange / Act / Assert، واسمه بيوصف السلوك.
- الـ CI على GitHub بقى بيعمل `npm ci` قبل ما يشغّل تستات الفرونت.

## ملاحظة

مفيش mock لـ Supabase لأن المشروع مش بيستخدم Supabase — الباك إند PostgreSQL وExpress.
التستات الحالية مش بتلمس شبكة ولا قاعدة بيانات، عشان كده مش محتاجة mock.
لو حبيتي integration test بيضرب الـ API فعلاً، ده محتاج سيرفر وهمي (msw أو supertest) — خطوة تانية.
