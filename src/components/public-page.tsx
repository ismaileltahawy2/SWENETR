import { useEffect, useState, type FormEvent } from "react";
import { submitPublicMessage } from "@/lib/api/commerce.functions";

type PublicPageKind = "about" | "contact" | "suggestions" | "policies";
type Language = "ar" | "en";
const pageCopy: Record<Language, Record<PublicPageKind, { eyebrow: string; title: string; body: string; note: string; panelTitle: string; panelBody: string; panelLink: string }>> = {
  ar: {
    about: { eyebrow: "ABOUT THE NETWORK", title: "تجارة مترابطة،\nبمسارات أذكى.", body: "الشبكة شبكة تجارة ذكية تهدف إلى ربط التجار والموردين والعملاء، وتوحيد بيانات المنتجات والمخزون والطلبات، مع البحث عن مسارات بديلة لإتمام البيع عندما يتعثر المسار الأساسي.", note: "نحن في مرحلة الإطلاق الأولي. بعض الخدمات والتكاملات ما زالت قيد التطوير، ولن نعرضها كأنها تعمل قبل اختبارها فعليًا.", panelTitle: "الجذور المصرية. رؤية عالمية.", panelBody: "Ancient roots. Modern commerce.", panelLink: "استكشف المتجر ↗" },
    contact: { eyebrow: "CONTACT THE TEAM", title: "خلّينا\nنتواصل.", body: "أرسل استفسارك إلى فريق المشروع من خلال النموذج. سيتم حفظ الرسالة للمراجعة، ولا يعني الإرسال أن الرد الفوري متاح في هذه المرحلة.", note: "يرجى عدم إدخال كلمات مرور أو بيانات بنكية أو معلومات شخصية حساسة.", panelTitle: "قبل استخدام النسخة التجريبية", panelBody: "اقرأ المعلومات المعروضة بعناية، وتحقق من كل تفاصيل المنتج والبائع قبل اتخاذ قرار الشراء.", panelLink: "استكشف المتجر ↗" },
    suggestions: { eyebrow: "YOUR IDEA MATTERS", title: "اقترح\nالتطوير القادم.", body: "شاركنا فكرة أو تحسينًا يساعد التجار والموردين والعملاء. ستُحفظ المقترحات للمراجعة ضمن تطوير المشروع.", note: "إرسال المقترح لا يعني اعتماده تلقائيًا أو نقله إلى خطة التنفيذ.", panelTitle: "قبل استخدام النسخة التجريبية", panelBody: "اقرأ المعلومات المعروضة بعناية، وتحقق من كل تفاصيل المنتج والبائع قبل اتخاذ قرار الشراء.", panelLink: "استكشف المتجر ↗" },
    policies: { eyebrow: "USAGE POLICIES", title: "استخدام واضح،\nوتجارة مسؤولة.", body: "تُستخدم النسخة الحالية للتجربة الأولية وفهم تدفق عرض المنتجات والطلبات. الأسعار والمخزونات التجريبية يجب التحقق منها قبل أي تعامل تجاري فعلي.", note: "الدفع الإلكتروني، والتحقق التجاري الكامل، والتكاملات الخارجية وتسوية النزاعات ليست مفعّلة في هذه النسخة. لا تعتبر أي طلب مؤكدًا أو مدفوعًا إلا بعد تأكيد البائع مباشرة.", panelTitle: "قبل استخدام النسخة التجريبية", panelBody: "اقرأ المعلومات المعروضة بعناية، وتحقق من كل تفاصيل المنتج والبائع قبل اتخاذ قرار الشراء.", panelLink: "استكشف المتجر ↗" },
  },
  en: {
    about: { eyebrow: "ABOUT THE NETWORK", title: "Connected trade,\nsmarter routes.", body: "SWENETR is a smart trade network designed to connect merchants, suppliers, and customers, unify product, inventory, and order information, and find alternative routes when the primary sales path is blocked.", note: "We are in an early launch stage. Some services and integrations are still under development and will not be presented as operational before they are tested.", panelTitle: "Egyptian roots. A global vision.", panelBody: "Ancient roots. Modern commerce.", panelLink: "Explore the store ↗" },
    contact: { eyebrow: "CONTACT THE TEAM", title: "Let's\nconnect.", body: "Send your question to the project team using this form. Your message will be saved for review; submitting it does not guarantee an immediate reply at this stage.", note: "Do not include passwords, banking details, or sensitive personal information.", panelTitle: "Before using the preview", panelBody: "Read the information carefully and verify product and seller details before making a purchase decision.", panelLink: "Explore the store ↗" },
    suggestions: { eyebrow: "YOUR IDEA MATTERS", title: "Suggest the\nnext improvement.", body: "Share an idea or improvement that could help merchants, suppliers, and customers. Suggestions are saved for review as part of the project's development.", note: "Submitting a suggestion does not automatically approve it or add it to the implementation plan.", panelTitle: "Before using the preview", panelBody: "Read the information carefully and verify product and seller details before making a purchase decision.", panelLink: "Explore the store ↗" },
    policies: { eyebrow: "USAGE POLICIES", title: "Clear use,\nresponsible trade.", body: "This version is for early testing and understanding the product-listing and order flow. Verify all preview prices and stock levels before any real commercial transaction.", note: "Online payments, full merchant verification, external integrations, and dispute resolution are not enabled in this version. Do not treat an order as confirmed or paid until the seller confirms it directly.", panelTitle: "Before using the preview", panelBody: "Read the information carefully and verify product and seller details before making a purchase decision.", panelLink: "Explore the store ↗" },
  },
};
const formCopy = {
  ar: { contactTitle: "أرسل استفسارك", suggestionTitle: "أرسل مقترحك", name: "الاسم (اختياري)", namePlaceholder: "اسمك", email: "البريد الإلكتروني (اختياري)", subject: "الموضوع", contactSubject: "موضوع الاستفسار", suggestionSubject: "عنوان المقترح", details: "التفاصيل", detailsPlaceholder: "اكتب التفاصيل هنا…", sending: "جارٍ الإرسال…", submit: "إرسال للمراجعة ↗", saved: "تم حفظ رسالتك للمراجعة.", reference: "رقم المتابعة:", failed: "تعذر حفظ الرسالة الآن. حاول مرة أخرى لاحقًا.", back: "العودة إلى المتجر ↗", about: "من نحن", contact: "اتصل بنا", suggestions: "المقترحات", policies: "سياسات الاستخدام" },
  en: { contactTitle: "Send your question", suggestionTitle: "Send your suggestion", name: "Name (optional)", namePlaceholder: "Your name", email: "Email (optional)", subject: "Subject", contactSubject: "Question topic", suggestionSubject: "Suggestion title", details: "Details", detailsPlaceholder: "Write the details here…", sending: "Sending…", submit: "Submit for review ↗", saved: "Your message has been saved for review.", reference: "Reference:", failed: "We couldn't save your message. Please try again later.", back: "Back to store ↗", about: "About us", contact: "Contact us", suggestions: "Suggestions", policies: "Usage policies" },
} as const;
export function PublicInfoPage({ kind }: { kind: PublicPageKind }) {
  const [language, setLanguage] = useState<Language>("ar");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reference, setReference] = useState("");
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("swenetr-language");
      if (saved === "en" || saved === "ar") setLanguage(saved);
    } catch { /* retain Arabic if storage is unavailable */ }
  }, []);
  const copy = pageCopy[language][kind];
  const labels = formCopy[language];
  const formEnabled = kind === "contact" || kind === "suggestions";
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
      if (result.ok) { setReference(result.reference); setMessage(labels.saved); form.reset(); }
    } catch (error) { setMessage(error instanceof Error ? error.message : labels.failed); }
    finally { setBusy(false); }
  }
  return <main className="sw-page sw-info-page" dir={language === "ar" ? "rtl" : "ltr"}>
    <header className="sw-nav"><a className="sw-brand" href="/"><img className="sw-wordmark-image" src="/brand/swenetr-wordmark.svg" alt="SWENETR — Smart Trade Network" /></a><a className="sw-nav-cta" href="/">{labels.back}</a></header>
    <section className="sw-info-layout"><div className="sw-info-copy"><p className="sw-overline">{copy.eyebrow}</p><h1>{copy.title.split("\n").map((line, index) => <span key={line}>{index > 0 && <br/>}{line}</span>)}</h1><p>{copy.body}</p><div className="sw-info-note">{copy.note}</div></div>
      {formEnabled ? <form className="sw-info-form" onSubmit={submit}><h2>{kind === "contact" ? labels.contactTitle : labels.suggestionTitle}</h2><label>{labels.name}<input name="name" maxLength={90} placeholder={labels.namePlaceholder} /></label><label>{labels.email}<input name="email" type="email" maxLength={180} placeholder="name@example.com" /></label><label>{labels.subject}<input name="subject" required minLength={3} maxLength={120} placeholder={kind === "contact" ? labels.contactSubject : labels.suggestionSubject}/></label><label>{labels.details}<textarea name="message" required minLength={10} maxLength={3000} rows={6} placeholder={labels.detailsPlaceholder}/></label><button className="sw-button sw-button-gold" disabled={busy}>{busy ? labels.sending : labels.submit}</button>{message && <p className="sw-info-feedback" role="status">{message}{reference && <strong> {labels.reference} {reference}</strong>}</p>}</form> : <div className="sw-info-panel"><img src="/brand/swenetr-mark.svg" alt=""/><h2>{copy.panelTitle}</h2><p>{copy.panelBody}</p><a href="/">{copy.panelLink}</a></div>}
    </section><footer className="sw-info-footer"><a href="/about">{labels.about}</a><a href="/contact">{labels.contact}</a><a href="/suggestions">{labels.suggestions}</a><a href="/policies">{labels.policies}</a></footer>
  </main>;
}
