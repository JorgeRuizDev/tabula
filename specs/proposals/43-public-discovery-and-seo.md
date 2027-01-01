# Public discovery and SEO

[Issue #43](https://github.com/JorgeRuizDev/tabula/issues/43) · Design · [Index](README.md) · [Preview](previews/43.png) · [HTML](mocks.html#43)

References · #29 · index.html · src/app/router.ts · src/app/manifest.ts · rendimiento.md.

## Goal

Help guitarists and bassists discover Tabula and decide whether their own tabs fit the available practice and editing tools.

## Workflow

Publish a static product page at /practice/ with a direct Open Tabula link to the existing library. Link from the public project description and the app footer. Offer a walkthrough for opening an authorized tab, selecting a part and looping a difficult passage. Link to focused guides for the editor, sync, feedback and offline preparation. Add a comparison guide based on dated official sources for Rocksmith, Songsterr, Simply Guitar and Yousician.

![Proposed layout for Public discovery and SEO](previews/43.png)

## Rules

Keep public HTML independent of IndexedDB, account state and audio engines. Map each page to a distinct search intent using available query data. Verify formats, pricing, license, privacy claims and screenshots against the deployed release. Explain the bring-your-own-score model and external video requirements. Use English first and publish complete Spanish counterparts with reciprocal language links. Generate public-only sitemap and robots files, self-canonicals, unique titles, descriptions, social previews and factual application structured data. Serve route-specific noindex for private app pages and real 404 responses for unknown public paths. Keep personal content out of metadata and analytics.

## Acceptance checks

- Fetch each public page without JavaScript and verify headings, navigation, canonical URLs and the app link.
- Validate structured data, social cards, sitemap, robots, localized pairs and private-route exclusions against the production origin.
- Check mobile layout, accessibility, performance budgets and layout shifts.
- Reopen an existing library, launch an associated file and follow an existing song link offline.
- Document owner-authorized Search Console and Bing setup, baseline impressions, clicks, query coverage and aggregate app opens.
- Review claims with every release.

## Decision for review

Confirm whether /practice/ should become the public landing URL or whether the root should serve public content. Preserve the existing library URL and installed launch behavior until routing and file-handling tests pass.
