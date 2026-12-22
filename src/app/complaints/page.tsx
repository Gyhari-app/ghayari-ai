import type { Metadata } from "next";
import Link from "next/link";
import { SupportContact } from "@/components/garage/support-contact";
import { canonical } from "@/lib/seo";

export const metadata: Metadata = {
  title: "الشكاوى والتظلمات | زهاب",
  description: "كيف تقدّم شكوى إلى زهاب عن منتج أو خدمة أو مورد، والبيانات المطلوبة لمراجعتها.",
  ...canonical("/complaints"),
};

export default function ComplaintsPage() {
  return <main className="gh-legal" dir="rtl">
    <nav className="gh-legal-nav"><Link href="/">الرئيسية</Link> / الشكاوى والتظلمات</nav>
    <h1>الشكاوى والتظلمات</h1>
    <p className="gh-legal-draft">مسودة قابلة للمراجعة القانونية — لا تعتبر نهائية حتى اعتمادها من محامٍ مرخّص في دولة الإمارات.</p>

    <section>
      <h2>١. تقديم الشكوى</h2>
      <p>يحق لأي مستخدم تقديم شكوى تتعلق بالمنتجات أو الخدمة أو التعامل مع الموردين، وذلك عبر البريد الإلكتروني التالي.</p>
      <SupportContact />
    </section>

    <section>
      <h2>٢. البيانات المطلوبة</h2>
      <ul>
        <li>رقم الطلب (إن وُجد).</li>
        <li>وصف واضح للمشكلة.</li>
        <li>صور أو مستندات داعمة.</li>
        <li>بيانات التواصل (البريد الإلكتروني أو رقم الهاتف).</li>
      </ul>
    </section>

    <section>
      <h2>٣. مدة المعالجة</h2>
      <p>تلتزم زهاب بالرد الأولي خلال يومَي عمل. يُبلَّغ صاحب الشكوى بالنتيجة النهائية أو بمستجدات المعالجة خلال المدة المحددة بحسب طبيعة الشكوى.</p>
    </section>

    <section>
      <h2>٤. التصعيد</h2>
      <p>في حال عدم الرضا عن نتيجة المعالجة، يحق للمستخدم التصعيد إلى إدارة المنصة، أو اللجوء إلى الجهات الرسمية المختصة بحماية المستهلك في الإمارة المعنيّة.</p>
    </section>

    <section>
      <h2>٥. التزام المنصة</h2>
      <p>تتعامل زهاب مع جميع الشكاوى بجدية وسرية. لن يتأثر حساب المستخدم أو تقييمه بسبب تقديم شكوى مشروعة.</p>
    </section>

    <footer className="gh-legal-footer"><Link href="/">العودة للرئيسية</Link></footer>
  </main>;
}
