import type { Metadata } from "next";
import Link from "next/link";
import { BsesSplitApp } from "./_components/bses-split-app";
import { buildMetadata } from "@/lib/seo";
import {
  breadcrumbLd,
  organizationLd,
  softwareApplicationLd,
} from "@/lib/jsonld";
import { SITE } from "@/lib/site";

const SLUG = "/calculators/bses-bill-split";

export const metadata: Metadata = buildMetadata({
  title: "BSES Submeter Bill Split Calculator — Delhi 100 Free Units Each",
  description:
    "Split one BSES Delhi (BRPL / BYPL) electricity bill between two submetered houses. Shares the 200 free units fairly — 100 each — and sends the breakdown on WhatsApp.",
  path: SLUG,
  keywords: [
    "bses bill split calculator",
    "submeter bill calculator delhi",
    "electricity bill split tenant landlord",
    "delhi 200 units free split",
    "brpl bypl submeter",
    "sub meter electricity bill calculation",
  ],
});

export default function BsesBillSplitPage() {
  const breadcrumb = breadcrumbLd([
    { name: "Home", path: "/" },
    { name: "Calculators", path: "/calculators/split-bill" },
    { name: "BSES Bill Split", path: SLUG },
  ]);
  const software = softwareApplicationLd({
    name: "BSES Submeter Bill Split Calculator",
    description:
      "Splits a Delhi BSES electricity bill between two submetered households, sharing the 200-unit subsidy as 100 free units each. WhatsApp share, PDF and image export.",
    path: SLUG,
    category: "FinanceApplication",
  });

  return (
    <main className="flex-1">
      <section className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto max-w-xl px-4 py-8 sm:px-6 sm:py-10">
          <nav aria-label="Breadcrumb" className="text-sm text-slate-500 dark:text-slate-400">
            <ol className="flex items-center gap-2">
              <li>
                <Link href="/" className="hover:text-slate-900 dark:hover:text-slate-200">
                  {SITE.name}
                </Link>
              </li>
              <li aria-hidden>›</li>
              <li className="text-slate-900 dark:text-slate-100" aria-current="page">
                BSES Bill Split
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            BSES Submeter Bill Splitter
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-400 sm:text-lg">
            Enter the BSES bill and both submeter readings. Each house gets its
            first 100 units free; only units above 100 are charged.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-xl px-4 py-6 sm:px-6 sm:py-8">
        <BsesSplitApp />
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationLd()) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(software) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
    </main>
  );
}
