import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import { JsonLd } from "@/components/json-ld";
import { SiteFooter } from "@/components/site-footer";
import { TranslationFlowDemo } from "@/components/translation-flow-demo";
import { howItWorksCopy } from "@/lib/how-it-works";
import { isLocale, localeNames, locales } from "@/lib/i18n";
import { chromeWebStoreUrl, pageMetadata, siteUrl } from "@/lib/site";

type PageProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const content = howItWorksCopy[locale];
  return pageMetadata(
    locale,
    content.meta.title,
    content.meta.description,
    "/how-it-works",
    content.meta.keywords,
  );
}

export default async function HowItWorksPage({ params }: PageProps) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = howItWorksCopy[locale];
  const pageUrl = `${siteUrl}/${locale}/how-it-works`;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "HowTo",
      name: content.hero.title,
      description: content.hero.tldr,
      url: pageUrl,
      step: content.steps.map((step, index) => ({
        "@type": "HowToStep",
        position: index + 1,
        name: step.title,
        text: `${step.lead} ${step.points.join(" ")}`,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: content.faqs.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.answer,
        },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "VidLingo",
          item: siteUrl,
        },
        {
          "@type": "ListItem",
          position: 2,
          name: content.navLabel,
          item: pageUrl,
        },
      ],
    },
  ];

  return (
    <div className="page">
      <JsonLd data={jsonLd} />

      <header>
        <BrandMark />
        <nav className="languages" aria-label="Language">
          {locales.map((item) => (
            <Link
              key={item}
              href={`/${item}/how-it-works`}
              hrefLang={item}
              aria-current={item === locale ? "page" : undefined}
            >
              {localeNames[item]}
            </Link>
          ))}
        </nav>
      </header>

      <main>
        <section>
          <h1>{content.hero.title}</h1>
          <p className="tldr">{content.hero.tldr}</p>
          <p className="updated">{content.hero.updated}</p>
        </section>

        <section>
          <h2>{content.scenariosHeading}</h2>
          <TranslationFlowDemo demo={content.demo} />
          <div className="scenario-list">
            {content.scenarios.map((scenario) => (
              <div key={scenario.id} className="scenario-item">
                <h3>{scenario.title}</h3>
                <p>{scenario.summary}</p>
                <p className="scenario-outcome">{scenario.outcome}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2>{content.stepsHeading}</h2>
          <ol className="step-list">
            {content.steps.map((step) => (
              <li key={step.number} className="step-item">
                <div className="step-header">
                  <span className="step-num">{step.number}</span>
                  <h3>{step.title}</h3>
                </div>
                <p>{step.lead}</p>
                <ul className="bullet-list">
                  {step.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                {step.comparison && (
                  <figure>
                    <div className="frame">
                      <div className="track">
                        <h3>{step.comparison.beforeLabel}</h3>
                        {step.comparison.beforeCues.map((cue) => (
                          <div key={`${cue.time}-${cue.source}`} className="cue">
                            <span className="time">{cue.time}</span>
                            <span className="en">{cue.source}</span>
                            <span className="zh">{cue.target}</span>
                            {cue.note && <span className="skipped">{cue.note}</span>}
                          </div>
                        ))}
                      </div>
                      <div className="track ours">
                        <h3>{step.comparison.afterLabel}</h3>
                        {step.comparison.afterCues.map((cue) => (
                          <div key={`${cue.time}-${cue.source}`} className="cue">
                            <span className="time">{cue.time}</span>
                            <span className="en">{cue.source}</span>
                            <span className="zh">{cue.target}</span>
                            {cue.note && <span className="skipped">{cue.note}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                    <figcaption>{step.comparison.caption}</figcaption>
                  </figure>
                )}
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2>{content.faqsHeading}</h2>
          <div className="faq-list">
            {content.faqs.map((faq) => (
              <article key={faq.question} className="faq-item">
                <h3>{faq.question}</h3>
                <p>{faq.answer}</p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <p>{content.cta.text}</p>
          <div className="cta">
            <a className="btn" href={chromeWebStoreUrl} target="_blank" rel="noopener">
              {content.cta.button}
            </a>
            <Link className="btn btn-quiet" href="/">
              {content.cta.homeLink}
            </Link>
          </div>
        </section>
      </main>

      <SiteFooter locale={locale} />
    </div>
  );
}
