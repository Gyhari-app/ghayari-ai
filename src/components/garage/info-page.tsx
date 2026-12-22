import type { ReactNode } from "react";
import Link from "next/link";
import { SiteLogo } from "@/components/garage/site-logo";

export type InfoSection = { title: string; items: string[] };

/** Static explainer page: heading, numbered sections, then links. */
export function InfoPage({ title, intro, sections, children }: { title: string; intro: string; sections: InfoSection[]; children: ReactNode }) {
  return (
    <main className="supplier-page" dir="rtl">
      <header className="supplier-header">
        <Link href="/" className="supplier-brand" style={{ minHeight: 44, fontSize: 21, gap: 9, color: "var(--ink)" }}><SiteLogo /></Link>
      </header>
      <h1 style={{ fontSize: 30, margin: "24px 0 8px" }}>{title}</h1>
      <p style={{ lineHeight: 2, maxWidth: 760 }}>{intro}</p>
      {sections.map((section, i) => (
        <section key={section.title} className="supplier-form-card" style={{ margin: "12px 0" }}>
          <h2 style={{ fontSize: 19, marginTop: 0 }}>{i + 1}. {section.title}</h2>
          <ul style={{ lineHeight: 2, paddingInlineStart: 20 }}>
            {section.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      ))}
      <nav style={{ display: "flex", flexWrap: "wrap", gap: 20, margin: "20px 0 50px" }}>{children}</nav>
    </main>
  );
}
