import { notFound, redirect } from "next/navigation";
import { dgSlug } from "@/content/case-studies/data-governance";
import { getCaseStudyPath } from "@/i18n/routes";

import { projects } from "@/content/projects";
import { getCaseStudy } from "@/content/case-studies";

import CaseStudyLayout from "@/components/case-study/case-study-layout";

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

export default async function CaseStudyPage({ params }: PageProps) {
  const { slug } = await params;
  if (slug === dgSlug) redirect(getCaseStudyPath(slug, "en"));

  const project = projects.find(
    (project) => project.slug === slug
  );

  const caseStudy = getCaseStudy(slug);

  if (!project || !caseStudy) {
    notFound();
  }

  return (
    <CaseStudyLayout
      project={project}
      caseStudy={caseStudy}
    />
  );
}