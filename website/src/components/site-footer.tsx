import Link from "next/link";
import { howItWorksCopy } from "@/lib/how-it-works";
import { copy, type Locale } from "@/lib/i18n";

export function SiteFooter({ locale }: { locale: Locale }) {
  const { footer } = copy[locale];
  const howLabel = howItWorksCopy[locale].navLabel;

  return (
    <footer>
      <span>VidLingo</span>
      <nav aria-label="Footer">
        <Link href={`/${locale}/how-it-works`}>{howLabel}</Link>
        <Link href={`/${locale}/privacy`}>{footer.privacy}</Link>
        <Link href={`/${locale}/terms`}>{footer.terms}</Link>
      </nav>
    </footer>
  );
}
