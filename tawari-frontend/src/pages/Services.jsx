import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE } from "../api";
import { useAuth } from "../auth";

import medical from "../assets/services-medical.png";
import gas from "../assets/services-gas.png";
import electricity from "../assets/services-electricity.png";
import water from "../assets/services-water.png";
import traffic from "../assets/services-traffic.png";
import police from "../assets/services-police.png";
import fire from "../assets/services-fire.png";
import council from "../assets/services-council.png";
import checkBadge from "../assets/services-check.svg";
import "./Services.css";

// الترتيب هنا هو الترتيب البصري من الشمال لليمين زي Figma
const CARDS = [
  { key: "medical", w: 140, h: 78, title: "الطوارئ الطبية", sub: "الإسعاف والحالات الصحية", img: medical, match: /اسعاف|طبي/ },
  { key: "gas", w: 56, h: 67, title: "طوارئ الغاز", sub: "تسرب الغاز ومخاطره", img: gas, match: /غاز/ },
  { key: "electricity", w: 85, h: 76, title: "طوارئ الكهرباء", sub: "الأعطال الكهربائية", img: electricity, match: /كهرب/ },
  { key: "water", w: 64, h: 68, title: "طوارئ المياه", sub: "انقطاع أو تسرب المياه", img: water, match: /مياه|ماء/ },
  { key: "traffic", w: 90, h: 90, title: "المرور", sub: "المرور والحوادث", img: traffic, match: /مرور/ },
  { key: "police", w: 135, h: 81, title: "الشرطة", sub: "الأمن والسلامة", img: police, match: /شرط/ },
  { key: "fire", w: 152, h: 78, title: "المطافي", sub: "مكافحة الحرائق", img: fire, match: /مطاف|حريق|اطفاء/, flip: true },
  { key: "council", w: 131, h: 91, title: "مجلس المدينة", sub: "الخدمات العامة والطرق", img: council, match: /مجلس|مدين/ },
];

const normalize = (s) => s.replace(/[أإآ]/g, "ا");

function agencyNames(a) {
  return Object.entries(a)
    .filter(([k, v]) => k.startsWith("name") && typeof v === "string")
    .map(([, v]) => normalize(v))
    .join(" ");
}

export default function Services() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [agencies, setAgencies] = useState(null); // null = جاري التحميل
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/agencies`)
      .then((r) => {
        if (!r.ok) throw new Error("bad response");
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setAgencies(Array.isArray(data) ? data : data.agencies || []);
      })
      .catch(() => {
        if (!cancelled) {
          setError(true);
          setAgencies([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const findAgency = (card) =>
    agencies ? agencies.find((a) => card.match.test(agencyNames(a))) : null;

  // الخدمات الـ8 محتاجة حساب: الزائر يتحوّل لتسجيل الدخول / إنشاء حساب ويرجع لنفس الخدمة
  const choose = (card) => {
    const agency = findAgency(card);
    if (!agency || authLoading) return;
    const to = `/report?agency=${agency.id}`;
    if (!user) {
      navigate("/login", {
        state: { from: to, notice: "سجّل دخولك أو أنشئ حسابًا لتقديم بلاغ، وهترجع لنفس الخدمة بعد التسجيل." },
      });
      return;
    }
    navigate(to);
  };

  // SOS مفتوح للجميع: صفحة لوحدها (نوع الحالة + الموبايل + الموقع)
  const sos = () => navigate("/sos");

  return (
    <div className="services-page" dir="rtl">
      

      <div className="svc-sos">
        <h2>حالة طوارئ ؟</h2>
        <p>للحرائق والحوادث وتسرب الغاز والحالات الحرجة</p>
        <button type="button" onClick={sos}>
          طلب مساعدة عاجلة --SOS
        </button>
      </div>

      <h1 className="svc-title">اختر نوع الخدمة</h1>
      <p className="svc-subtitle">حدد الجهة التي تحتاج إلى التواصل معها</p>

      {error && (
        <p className="svc-error">تعذر تحميل الجهات، تأكد إن السيرفر شغال ثم حدّث الصفحة.</p>
      )}

      <div className="svc-grid">
        {CARDS.map((card) => {
          const missing = agencies !== null && !findAgency(card);
          return (
            <button
              key={card.key}
              type="button"
              className={`svc-card${missing ? " is-missing" : ""}`}
              onClick={() => choose(card)}
              disabled={missing}
              title={missing ? "الجهة دي غير متاحة حالياً" : undefined}
            >
              <img className="svc-check" src={checkBadge} alt="" />
              <span className="svc-img">
                <img
                  src={card.img}
                  alt=""
                  style={{
                    width: card.w,
                    height: card.h,
                    transform: card.flip ? "scaleX(-1)" : undefined,
                  }}
                />
              </span>
              <span className="svc-name">{card.title}</span>
              <span className="svc-sub">{card.sub}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
