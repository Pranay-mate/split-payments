import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const routes: { path: string; changeFrequency: "weekly" | "monthly" | "yearly"; priority: number }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/features", changeFrequency: "monthly", priority: 0.8 },
    { path: "/about", changeFrequency: "monthly", priority: 0.7 },
    { path: "/calculators/trip", changeFrequency: "monthly", priority: 0.9 },
    { path: "/calculators/split-bill", changeFrequency: "monthly", priority: 0.85 },
    { path: "/calculators/bses-bill-split", changeFrequency: "monthly", priority: 0.85 },
    { path: "/use-cases/split-rent", changeFrequency: "monthly", priority: 0.75 },
    { path: "/use-cases/trip-expenses", changeFrequency: "monthly", priority: 0.75 },
    { path: "/use-cases/roommate-utilities", changeFrequency: "monthly", priority: 0.75 },
    { path: "/use-cases/group-dinner", changeFrequency: "monthly", priority: 0.75 },
    { path: "/use-cases/financial-health-india", changeFrequency: "monthly", priority: 0.85 },
    { path: "/privacy", changeFrequency: "yearly", priority: 0.4 },
    { path: "/terms", changeFrequency: "yearly", priority: 0.4 },
  ];

  return routes.map((r) => ({
    url: absoluteUrl(r.path),
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}
