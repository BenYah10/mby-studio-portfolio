# MBY Consulting

> **Business Analysis · Functional Analysis · ERP & Business Systems**\
> Connecting business needs, processes, systems and data to design practical, reliable and user-centered digital solutions.

**Professional portfolio and independent consulting initiative**\
Mohamed Ben Yahmed · Montréal, Québec, Canada

[Live portfolio — Français](https://mbyconsulting.ca/fr/) · [Live portfolio — English](https://mbyconsulting.ca/en/) · [GitHub repository](https://github.com/BenYah10/mby-studio-portfolio)

[![MBY Consulting homepage, English version, showing the interactive professional signature](docs/images/readme/hero-homepage-en.webp)](docs/images/readme/hero-homepage-en.webp)

*MBY Consulting in production — English homepage and interactive Signature V2.6.*

---

## Overview

MBY Consulting is a bilingual professional portfolio and digital solution designed to demonstrate my approach to business analysis, functional architecture, enterprise systems, operational improvement and digital transformation.

Rather than presenting a traditional online résumé, the platform demonstrates **how business needs are understood, structured, translated into functional requirements, validated and delivered**.

The project has evolved from the original MBY Studio portfolio into a consulting-oriented platform that combines public-facing services, interactive case studies, professional recommendations and internal administration capabilities.

MBY Consulting is an independent professional initiative in development. The existing GitHub repository retains its historical technical name, `mby-studio-portfolio`.

## Areas of expertise

| Area | Capabilities |
| --- | --- |
| **Business & functional analysis** | Requirements elicitation, business rules, functional specifications, fit/gap analysis and acceptance criteria |
| **Process & systems mapping** | End-to-end workflows, application interactions, information flows and control points |
| **ERP & application analysis** | ERP processes, Procure-to-Pay (P2P), supply chain, application issues and functional impacts |
| **Operational improvement** | Identification of operational friction, prioritization, recommendations and performance indicators |
| **Data governance & business intelligence** | Data lifecycle rules, data quality, Power BI, KPIs and decision support |
| **Digital solution delivery** | Solution framing, user experience, functional validation, testing, documentation and release management |

## Delivery approach

**Understand → Map → Analyze → Define → Validate → Deliver → Improve**

This approach is applied to case studies and platform features through functional requirements, traceable business rules, design decisions, implementation, acceptance testing and release documentation.

## Platform capabilities

| Capability | Description | Delivery status |
| --- | --- | --- |
| Bilingual professional website | French and English public experience, service offering and professional positioning | Live |
| Custom domain | Official website at `mbyconsulting.ca` | Live |
| Case studies | Structured business, systems, data and digital-product studies | Published |
| Professional recommendations | Submission, consent, email verification, review and controlled publication | Implemented |
| Data Governance & Data Lifecycle Management | Interactive bilingual case study with executable business rules and fictional scenarios | Released |
| Interactive homepage signature | Original 3D animation illustrating business questions across 12 professional profiles | Released |
| Internal administration | Restricted workflows for recommendations, retention governance and infrastructure/budget monitoring | Developed and tested internally |
| Contact and mandate acquisition | Public contact activation and future qualification, CRM and mandate-management workflows | Planned / in functional design |

Public availability and internal delivery status are distinguished intentionally. Restricted administration features are not part of the public visitor experience.

---

## Featured case studies and releases

### Data Governance & Data Lifecycle Management (DG-DLM)

**Data governance · Business rules · Functional architecture · Interactive decision support**

An interactive, bilingual case study demonstrating how data retention, publication, protection and lifecycle decisions can be modeled as explicit business rules and measurable outcomes.

It includes:

- Retention deadlines and applicable lifecycle rules.
- A Retention & Protection Explorer that evaluates the effect of dates and protection states.
- A Business Decision Explorer that models administrative decisions and their consequences.
- Publication and hold protections, review cycles and calculated purge eligibility.
- Simulated notification thresholds, illustrative scenarios and reproducible test cases.

**Delivery:** V1.0 released on December 18, 2026.\
**Validation:** 64/64 automated model tests passed in the release acceptance process.

The public demonstration uses fictional records and illustrative business rules. It does not execute real deletions or send real notifications. The illustrated retention periods are specific to the example model and do not constitute legal advice or a compliance certification.

[![DG-DLM Retention and Protection Explorer, fictional scenario S08, with a Protected result](docs/images/readme/dg-dlm-retention-explorer-en.webp)](docs/images/readme/dg-dlm-retention-explorer-en.webp)

*Scenario S08 — An active publication protects a fictional record five days after its applicable retention deadline. Capture from the public interactive demonstration.*

[![DG-DLM decision explanation and simulated notifications for the protected record](docs/images/readme/dg-dlm-decision-outcome-en.webp)](docs/images/readme/dg-dlm-decision-outcome-en.webp)

*Business-rule explanation, scheduled review and notification simulation; no real data is deleted and no real notification is sent.*

### Interactive homepage signature — MBY-HERO-01

**User experience · Interactive storytelling · Accessibility · Responsive design**

An original animated professional signature built around a circular portrait and 12 illustrative business scenarios representing different professional roles.

It combines synchronized questions, 3D motion, user-controlled playback, responsive behavior, reduced-motion support and French/English content.

**Delivery:** Signature V2.6 released on December 20, 2026.\
**Validation:** 13/13 automated tests passed in the release acceptance process.

The business scenarios are fictional examples of the types of challenges addressed through business and functional analysis.

### Manufacturing Business Systems Mapping

**Business systems analysis · Process architecture · ERP & CRM interactions**

A conceptual case study mapping a manufacturing operating model across CRM, ERP and procurement, project execution, field service, data and business intelligence.

The study covers business challenge framing, end-to-end processes, application and data architecture, process inventory, CRM and P2P deep dives, control points and improvement opportunities.

**Status:** Published conceptual study. No client implementation is claimed.

[![French-language conceptual enterprise process map showing 12 process stages and connected business systems](docs/images/readme/enterprise-process-map-fr.webp)](docs/images/readme/enterprise-process-map-fr.webp)

*Conceptual enterprise ecosystem map (French). Select the image to enlarge the process stages, system interactions, data flows and cross-functional controls.*

### Additional portfolio projects

| Project | Demonstrated capabilities | Status |
| --- | --- | --- |
| **BlueKioskTech** | Product strategy, functional analysis, innovation and digital product validation | Portfolio study · In development |
| **BIXI Operations Dashboard** | Power BI, operational analytics, data modeling and KPI-driven decision support | Portfolio study |
| **Executive AI English Coach** | AI-assisted learning, product design and knowledge architecture | Private development |
| **TripScore AI** | Product discovery, travel intelligence and recommendation logic | Product design |

[Explore the public case studies](https://mbyconsulting.ca/fr/)

---

## Professional recommendations, governance and administration

The platform includes a structured recommendation workflow with submission, consent, verification, review and publication controls.

[![Public Recommendations page with submission button and unattributed partial excerpts](docs/images/readme/professional-recommendations-en.webp)](docs/images/readme/professional-recommendations-en.webp)

*Public Recommendations page — verified professional recommendations and the submission entry point.*

Internal administration capabilities support operational oversight, lifecycle governance and infrastructure cost monitoring. These capabilities illustrate how functional requirements, security considerations and administrative workflows can be incorporated into a digital product.

The design separates the public visitor experience from restricted administrative functions. Lifecycle rules, access controls and traceability are treated as design requirements rather than as an afterthought.

## Technology stack

| Layer | Technology / approach |
| --- | --- |
| Application framework | Next.js 16 (App Router) |
| UI | React, TypeScript, reusable components |
| Styling & motion | Tailwind CSS, CSS Modules and Framer Motion |
| Localization | Bilingual FR/EN routing and content architecture |
| Data | PostgreSQL / Supabase |
| Supporting services | Resend (email), Cloudflare Turnstile (abuse prevention), Upstash Redis (rate limiting) |
| Quality & validation | Automated tests, TypeScript, ESLint and functional acceptance testing |
| Source control & deployment | Git, GitHub and Vercel |

## Repository structure

The codebase separates application routes, presentation, content, data-related resources and automated tests.

```text
app/          Application routes and page structure
components/   Reusable UI and feature components
content/      Structured content and case-study definitions
database/     Database-related project resources
i18n/         Internationalization resources
lib/          Shared application logic
public/       Public static assets
styles/       Shared styling
tests/        Automated tests
types/        Shared TypeScript types
```

This is a high-level view of the repository, not an inventory of private configuration or operational data.

## Design and governance principles

- Business-first thinking and clear functional reasoning.
- Responsive, bilingual and accessible user experiences.
- Explicit business rules and lifecycle decisions.
- Separation of content, presentation and reusable application logic.
- Privacy-aware handling of professional information.
- Restricted administration and controlled access to sensitive functions.
- Traceability, functional validation and documented delivery decisions.
- Progressive improvement based on operational needs and feedback.

## Local development

Install project dependencies and start the Next.js development server:

```bash
npm ci
npm run dev
```

Open `http://localhost:3000` to view the local application.

Build the production application:

```bash
npm run build
```

Features that depend on external services may require authorized environment-specific configuration. Credentials, API keys, private configuration and real personal data must not be committed to the repository.

## Quality and release workflow

The delivery approach follows a controlled progression:

```text
Scoped requirement / business decision
                 |
         Feature or fix branch
                 |
      Local checks and functional tests
                 |
        GitHub PR + Vercel Preview
                 |
    Acceptance and regression validation
                 |
            Merge to main
                 |
       Production deployment and UAT
```

Feature-level automated test results are reported in the relevant release documentation. They do not represent an exhaustive audit of the complete platform.

## Deployment

**Production:** [https://mbyconsulting.ca](https://mbyconsulting.ca/fr/)

| Language | Public entry point |
| --- | --- |
| Français (default) | [mbyconsulting.ca/fr/](https://mbyconsulting.ca/fr/) |
| English | [mbyconsulting.ca/en/](https://mbyconsulting.ca/en/) |

The platform is deployed through GitHub and Vercel. The public brand and official domain are MBY Consulting; the historical repository name has been retained to preserve technical continuity.

## Roadmap

### Delivered or implemented

- [x] Professional portfolio foundation and responsive experience.
- [x] Bilingual French/English public website.
- [x] Consulting-oriented service positioning and public case studies.
- [x] Manufacturing Business Systems Mapping conceptual case study.
- [x] Custom domain and MBY Consulting rebranding.
- [x] Professional recommendation submission and publication workflow.
- [x] Data Governance & Data Lifecycle Management interactive case study.
- [x] Interactive homepage signature (MBY-HERO-01).
- [x] Internal administration capabilities developed and tested.
- [x] GitHub / Vercel release workflow.

### Next evolution

- [ ] Expand service-oriented discovery by business role, sector and operational challenge.
- [ ] Activate public contact collection when operational prerequisites are met.
- [ ] Design and deliver prospect qualification and CRM workflows.
- [ ] Develop opportunity and mandate-management capabilities.
- [ ] Continue expanding the business systems, ERP and data governance case-study portfolio.
- [ ] Continue improving application quality, accessibility and operational maintainability.

These roadmap items are planned or under design; they are not presented as active production functionality.

---

## About

**Mohamed Ben Yahmed**\
Business Analyst · Functional Analyst · ERP & Business Systems\
Montréal, Québec, Canada

- [MBY Consulting — Professional portfolio](https://mbyconsulting.ca/fr/)
- [GitHub — BenYah10](https://github.com/BenYah10)

## License

© Mohamed Ben Yahmed. All Rights Reserved.
