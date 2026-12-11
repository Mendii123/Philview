/**
 * PMDI's own description of itself: the "Our Story", Vision and Mission text of the About page.
 *
 * **One source for the About page AND Philip** (Philip Grounded Core Plan, Bench decision 3,
 * 2026-10-02). The About page renders these strings and Philip's knowledge corpus
 * (`src/lib/philip/corpus.ts`) quotes them, so the page and the assistant cannot drift apart. Before
 * this file the text existed only as JSX in `AboutPage.tsx`, so Philip could not read it and answered
 * "what is philstar all about" with "I'll forward your question to our broker team".
 *
 * Pure and import-free, because `AboutPage.tsx` is a `'use client'` component and the corpus is
 * server-only: both may import this, neither drags the other in.
 *
 * Deliberately NOT here: "50+ projects", "5,000+ families" and "Metro Manila and Bulacan". They are
 * unsourced marketing figures that PMDI has not confirmed, so Philip must not state them.
 */

/** The six "Our Story" paragraphs, verbatim from the About page. */
export const COMPANY_STORY_PARAGRAPHS: readonly string[] = [
  'Philstar Marketing and Development, Inc. (PMDI) proudly offers a diverse portfolio of real estate developments, covering residential, commercial, and industrial projects.',
  "Since our inception in 1986, we have been guided by a vision of transformation and progress. In our early years, under the strategic direction of Mr. Henry Lim, PMDI made a pivotal decision to acquire and develop parcels of land in Bulacan - a region that was still largely underdeveloped at the time. Mr. Lim saw Bulacan's untapped potential and believed that the right planning and investments could unlock its growth.",
  'Today, Bulacan is recognized as the Gateway to the Northern Philippines.',
  'Over the decades, our unwavering dedication and strategic vision have propelled our expansion across the Philippines - encompassing the marketing and development of industrial hubs, residential communities, and commercial centers. Our growing portfolio includes landmark projects developed solely by PMDI or in collaboration with trusted affiliates and partners.',
  'Our success has not only empowered us to create impactful and accessible developments but also helped generate thousands of job opportunities for Filipinos.',
  'As nation builders, we are devoted to creating sustainable and thriving communities, contributing to the progress and prosperity of our nation. From our humble beginnings to becoming a significant player in the real estate industry, PMDI continues to shape communities with a shared commitment to building a better Philippines, one community at a time.',
];

export const COMPANY_VISION =
  'Our vision is to build a better Philippines by developing sustainable and thriving communities that embody the resilience and warmth of the Filipino people, transforming dreams into reality for generations to come.';

export const COMPANY_MISSION =
  "Our mission is to create impactful and accessible real estate developments that will cater to the evolving needs of the Filipino people and contribute to the nation's progress.";

/**
 * A three-sentence overview composed ONLY from the story above and `companyInfo.ts` (name, founding
 * year). Philip uses it as the first line of the company card; nothing in it is new information.
 */
export const COMPANY_OVERVIEW =
  'Philstar Marketing & Development Inc. (PMDI, also called Philstar) is a Philippine real estate developer established in 1986 that develops and markets residential, commercial and industrial projects. ' +
  'Under the direction of Mr. Henry Lim, PMDI acquired and developed land in Bulacan early on, a region now recognized as the Gateway to the Northern Philippines. ' +
  'PMDI describes itself as a nation builder devoted to creating sustainable and thriving communities.';
