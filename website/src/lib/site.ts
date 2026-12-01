import type { Metadata } from "next";
import { htmlLanguages, locales, type Locale } from "./i18n";

export const siteUrl = "https://www.vidlingo.online";
export const siteName = "VidLingo";
export const chromeWebStoreUrl = "https://chromewebstore.google.com/detail/vidlingo/aknhnkdkeiojehikedcpkpingbfkfldk";

export function languageAlternates(path = "") {
  return {
    ...Object.fromEntries(
      locales.map((locale) => [htmlLanguages[locale], `${siteUrl}/${locale}${path}`]),
    ),
    "x-default": `${siteUrl}/en${path}`,
  };
}

export function pageMetadata(
  locale: Locale,
  title: string,
  description: string,
  path = "",
  keywords: string[] = [],
): Metadata {
  const canonical = `${siteUrl}/${locale}${path}`;
  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    keywords,
    category: "technology",
    applicationName: siteName,
    authors: [{ name: siteName, url: siteUrl }],
    creator: siteName,
    publisher: siteName,
    alternates: { canonical, languages: languageAlternates(path) },
    openGraph: {
      type: "website",
      siteName,
      locale: htmlLanguages[locale].replace("-", "_"),
      url: canonical,
      title,
      description,
      images: [{ url: "/og-card.png", width: 1200, height: 630, alt: "VidLingo" }],
    },
    twitter: { card: "summary_large_image", title, description, images: ["/og-card.png"] },
  };
}
