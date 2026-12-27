/** MBY Studio T3 — six cohesive page compositions with localized source content. */
import Link from "next/link";
import Image from "next/image";
import type { Locale } from "@/i18n/config";
import { routePaths, getCaseStudyPath } from "@/i18n/routes";
import { projects, type Project } from "@/content/projects";
import { featuredWorkSlugs, innovationProjectSlug, t3, workShowcase } from "@/content/t3";
import { SiteShell } from "./site-shell";
import { ContactForm } from "./contact-form";
import { RecommendationsSection } from "./recommendations-section";
import { ServiceCards } from "./service-cards";
import { HeroSignature } from "./hero-signature";
import heroStyles from "./hero-signature.module.css";
export type MarketingPage="home"|"services"|"work"|"about"|"recommendations"|"contact";
function Buttons({locale}:{locale:Locale}){const c=t3[locale];return <div className="t3-actions"><Link className="t3-button" href={routePaths.work[locale]}>{c.seeWork}</Link><Link className="t3-button t3-button-secondary" href={routePaths.contact[locale]}>{c.talk}</Link></div>;}
const availableWork = projects.filter((project) => project.caseStudyAvailable);
const featuredWork = featuredWorkSlugs
  .map((slug) => availableWork.find((project) => project.slug === slug))
  .filter((project) => project !== undefined);
const innovationWork = availableWork.filter((project) => project.slug === innovationProjectSlug);
const labWork = availableWork.filter(
  (project) => project.slug !== innovationProjectSlug && !featuredWorkSlugs.includes(project.slug),
);

function WorkGrid({
  locale,
  items,
  cardHeading: CardHeading = "h3",
  layout = "featured",
}: {
  locale: Locale;
  items: Project[];
  cardHeading?: "h2" | "h3";
  layout?: "featured" | "innovation" | "lab";
}) {
  const { cards } = workShowcase[locale];
  const { caseStudy } = t3[locale];
  const imageSizes = layout === "featured"
    ? "(min-width: 1208px) 314px, (min-width: 960px) 33vw, (min-width: 691px) 50vw, 100vw"
    : "(min-width: 1208px) 508px, (min-width: 691px) 50vw, 100vw";

  return (
    <div className={`t3-cards t3-work-cards t3-work-cards-${layout}`}>
      {items.map((project) => {
        const copy = cards[project.slug];
        const title = copy?.title ?? project.title;
        const linkLabel = copy?.link ?? caseStudy;
        const media = project.media;
        const image = (locale === "fr" ? media?.imageFr : media?.imageEn) ?? media?.image;

        return (
          <article className="t3-card t3-work-card" key={project.slug}>
            {image && media && (
              <Image className="t3-visual" src={image} width={600} height={338}
                sizes={imageSizes} alt={copy?.imageAlt ?? media.alt} />
            )}
            <div className="t3-work-card-body">
              <p className="t3-eyebrow">{copy?.label ?? project.category}</p>
              <CardHeading className="t3-work-card-title">{title}</CardHeading>
              {copy?.question && <p className="t3-work-question">{copy.question}</p>}
              {copy?.summary && <p>{copy.summary}</p>}
              <Link href={getCaseStudyPath(project.slug, locale)} aria-label={`${linkLabel} · ${title}`}>
                {linkLabel} <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
export async function MarketingPages({locale,page}:{locale:Locale;page:MarketingPage}){
 const c=t3[locale];const meta=page==="home"?null:c.pages[page];
 const { innovationTitle, lab } = workShowcase[locale];
 return <SiteShell locale={locale}><main id="main-content">
 {page==="home"?<><section className={`t3-hero ${heroStyles.section}`}><div className={`t3-container ${heroStyles.layout}`}>
  <div className={heroStyles.title}><p className="t3-eyebrow">{c.heroEyebrow}</p><h1>Mohamed <br/>Ben Yahmed</h1><p className="t3-eyebrow">{c.tagline}</p></div>
  <HeroSignature locale={locale}/>
  <div className={heroStyles.body}><p className="t3-intro">{c.introduction}</p><p className="t3-small">{c.location}</p><Buttons locale={locale}/></div>
  </div></section><section className="t3-section"><div className="t3-container"><p className="t3-eyebrow">{c.pages.services.eyebrow}</p><h2>{c.pages.services.title}</h2><div className="t3-cards">{c.capabilities.map(item=><article className="t3-card" key={item.title}><h3>{item.title}</h3><p>{item.description}</p></article>)}</div></div></section>
  <section className="t3-section t3-section-soft" aria-labelledby="featured-work-title">
    <div className="t3-container">
      <p className="t3-eyebrow">{c.pages.work.eyebrow}</p>
      <h2 id="featured-work-title">{c.pages.work.title}</h2>
      <WorkGrid locale={locale} items={featuredWork} />
      {labWork.length > 0 && (
        <div className="t3-actions">
          <Link className="t3-work-lab-link" href={`${routePaths.work[locale]}#${lab.anchor}`}>
            {lab.link} <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </div>
  </section></>:
 <><section className="t3-page-head"><div className="t3-container"><p className="t3-eyebrow">{meta!.eyebrow}</p><h1>{meta!.title}</h1><p className="t3-intro">{meta!.lead}</p>

  {/* M08.05 — Recommendation submission CTA */}
  {page === "recommendations" &&
    (process.env.NODE_ENV === "development" ||
      process.env.NEXT_PUBLIC_MBY_RECOMMENDATIONS_ENABLED === "true") && (
      <div className="t3-recommendations-top-cta">
        <Link
          className="t3-button"
          href={routePaths.recommendationSubmit[locale]}
        >
          {locale === "fr"
            ? "Soumettre une recommandation"
            : "Submit a recommendation"}
        </Link>
      </div>
    )}

  </div></section><section className="t3-section"><div className="t3-container">{
 page==="services"?<><ServiceCards locale={locale}/><Buttons locale={locale}/></>:
 page==="work"?<WorkGrid locale={locale} items={featuredWork} cardHeading="h2" />:
 page==="about"?<><h2>{locale==="fr"?"Parcours et évolution":"Professional journey"}</h2><ol className="t3-steps">{c.story.map(item=><li key={item}>{item}</li>)}</ol><Buttons locale={locale}/></>:
 page==="recommendations"?<RecommendationsSection locale={locale}/>:
 <ContactForm locale={locale}/>
 }</div></section>
 {page === "work" && innovationWork.length > 0 && (
   <section className="t3-section t3-section-soft" aria-labelledby="work-innovation-title">
     <div className="t3-container">
       <h2 id="work-innovation-title">{innovationTitle}</h2>
       <WorkGrid locale={locale} items={innovationWork} layout="innovation" />
     </div>
   </section>
 )}
 {page === "work" && labWork.length > 0 && (
   <section id={lab.anchor} className="t3-section" aria-labelledby="work-lab-title">
     <div className="t3-container">
       <h2 id="work-lab-title">{lab.title}</h2>
       <WorkGrid locale={locale} items={labWork} layout="lab" />
     </div>
   </section>
 )}</>}
 </main></SiteShell>;
}
