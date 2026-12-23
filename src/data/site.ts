import type { SeoMetadata, SiteConfig } from "../types/portfolio";

export const siteConfig: SiteConfig = {
  siteUrl: "https://lntrl.dev",
  locale: "en",
  seoTitle: "linaturial | Junior Fullstack Developer",
  seoDescription:
    "linaturial is a Junior Fullstack Developer building clean interfaces, practical backend systems, and motion-driven web experiences.",
  ogImage: "/apple-touch-icon.png"
};

export function buildSeoMetadata(pathname: string): SeoMetadata {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const canonicalPath = normalizedPath === "/" ? "/" : normalizedPath.replace(/\/$/, "");

  return {
    canonical: `${siteConfig.siteUrl}${canonicalPath}`,
    title: siteConfig.seoTitle,
    description: siteConfig.seoDescription,
    ogImage: siteConfig.ogImage
  };
}
