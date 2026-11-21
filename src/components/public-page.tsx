import { useState, type FormEvent } from "react";
import { submitPublicMessage } from "@/lib/api/public-message.functions";

type PublicPageKind = "about" | "contact" | "suggestions" | "policies";
const pageCopy = {
  about: { eyebrow: "ABOUT THE NETWORK", title: "تجارة مترابطة،\nبمسارات أذكى.", body: "الشبكة شبكة تجارة ذكية تهدف إلى ربط التجار والموردين والعملاء، وتوحيد بيانات المنتجات والمخزون والطلبات، مع البحث عن مسارات بديلة لإتمام البيع عندما يتعثر المسار الأساسي.", note: "نحن في مرحلة الإطلاق الأولي. بعض الخدمات والتكاملات ما زالت قيد التطوير، ولن نعرضها كأنها تعمل قبل اختبارها فعليًا." },
  contact: { eyebrow: "CONTACT THE TEAM", title: "خلّينا\nنتواصل.", body: "أرسل استفسارك إلى فريق المشروع من خلال النموذج. سيتم حفظ الرسالة للمراجعة، ولا يعني الإرسال أن الرد الفوري متاح في هذه المرحلة.", note: "يرجى عدم إدخال كلمات مرور أو بيانات بنكية أو معلومات شخصية حساسة." },
  suggestions: { eyebrow: "YOUR IDEA MATTERS", title: "اقترح\nالتطوير القادم.", body: "شاركنا فكرة أو تحسينًا يساعد التجار والموردين والعملاء. ستُحفظ المقترحات للمراجعة ضمن تطوير المشروع.", note: "إرسال المقترح لا يعني اعتماده تلقائيًا أو نقله إلى خطة التنفيذ." },
  policies: { eyebrow: "USAGE POLICIES", title: "استخدام واضح،\nوتجارة مسؤولة.", body: "تُستخدم النسخة الحالية للتجربة الأولية وفهم تدفق عرض المنتجات والطلبات. الأسعار والمخزونات التجريبية يجب التحقق منها قبل أي تعامل تجاري فعلي.", note: "الدفع الإلكتروني، والتحقق التجاري الكامل، والتكاملات الخارجية وتسوية النزاعات ليست مفعّلة في هذه النسخة. لا تعتبر أي طلب مؤكدًا أو مدفوعًا إلا بعد تأكيد البائع مباشرة." },
} as const;
export function PublicInfoPage({ kind }: { kind: PublicPageKind }) {
  const copy = pageCopy[kind];
  const formEnabled = kind === "contact" || kind === "suggestions";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true); setMessage("");
    try {
      const result = await submitPublicMessage({ data: {
        kind: kind === "contact" ? "contact" : "suggestion",
        name: String(values.get("name") || ""),
        email: String(values.get("email") || ""),
        subject: String(values.get("subject") || ""),
        message: String(values.get("message") || ""),
      } });
      if (result.ok) { setReference(result.reference); setMessage("تم حفظ رسالتك للمراجعة."); form.reset(); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر حفظ الرسالة الآن. حاول مرة أخرى لاحقًا."); }
    finally { setBusy(false); }
  }
  return <main className="sw-page sw-info-page" dir="rtl">
    <header className="sw-nav"><a className="sw-brand" href="/"><img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" /></a><a className="sw-nav-cta" href="/">العودة إلى المتجر ↗</a></header>
    <section className="sw-info-layout"><div className="sw-info-copy"><p className="sw-overline">{copy.eyebrow}</p><h1>{copy.title.split("\n").map((line, index) => <span key={line}>{index > 0 && <br/>}{line}</span>)}</h1><p>{copy.body}</p><div className="sw-info-note">{copy.note}</div></div>
      {formEnabled ? <form className="sw-info-form" onSubmit={submit}><h2>{kind === "contact" ? "أرسل استفسارك" : "أرسل مقترحك"}</h2><label>الاسم (اختياري)<input name="name" maxLength={90} placeholder="اسمك" /></label><label>البريد الإلكتروني (اختياري)<input name="email" type="email" maxLength={180} placeholder="name@example.com" /></label><label>الموضوع<input name="subject" required minLength={3} maxLength={120} placeholder={kind === "contact" ? "موضوع الاستفسار" : "عنوان المقترح"}/></label><label>التفاصيل<textarea name="message" required minLength={10} maxLength={3000} rows={6} placeholder="اكتب التفاصيل هنا…"/></label><button className="sw-button sw-button-gold" disabled={busy}>{busy ? "جارٍ الإرسال…" : "إرسال للمراجعة ↗"}</button>{message && <p className="sw-info-feedback" role="status">{message}{reference && <strong> رقم المتابعة: {reference}</strong>}</p>}</form> : <div className="sw-info-panel"><img src="/brand/swenetr-mark.svg" alt=""/><h2>{kind === "about" ? "الجذور المصرية. رؤية عالمية." : "قبل استخدام النسخة التجريبية"}</h2><p>{kind === "about" ? "Ancient roots. Modern commerce." : "اقرأ المعلومات المعروضة بعناية، وتحقق من كل تفاصيل المنتج والبائع قبل اتخاذ قرار الشراء."}</p><a href="/">استكشف المتجر ↗</a></div>}
    </section><footer className="sw-info-footer"><a href="/about">من نحن</a><a href="/contact">اتصل بنا</a><a href="/suggestions">المقترحات</a><a href="/policies">سياسات الاستخدام</a></footer>
  </main>;
}
