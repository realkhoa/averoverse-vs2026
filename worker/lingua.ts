/**
 * @file worker/lingua.ts
 * @brief Cloudflare Worker scraper, HTML parser, and cache layer for public B1+ reading articles on Lingua.com.
 * @details Strictly fetches only allowlisted public reading track pages (`https://lingua.com/<lang>/reading/<slug>/`)
 * without bypassing any authentication, premium paywall, or anti-bot protections.
 */

import type {
  LinguaArticleDetail,
  LinguaArticleSummary,
  LinguaCefrLevel,
  LinguaQuizQuestion,
} from '../shared/types';

const FETCH_TIMEOUT_MS = 3500;
const INDEX_CACHE_TTL_MS = 10 * 60_000;
const ARTICLE_CACHE_TTL_MS = 15 * 60_000;

export const SUPPORTED_LINGUA_LANGUAGES = [
  { id: 'english', label: 'English' },
  { id: 'german', label: 'Deutsch (German)' },
  { id: 'french', label: 'Français (French)' },
  { id: 'spanish', label: 'Español (Spanish)' },
  { id: 'italian', label: 'Italiano (Italian)' },
  { id: 'portuguese', label: 'Português (Portuguese)' },
] as const;

const ALLOWED_LANG_SET = new Set<string>(SUPPORTED_LINGUA_LANGUAGES.map((l) => l.id));

const CEFR_RANK: Record<string, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6,
};

interface CacheEntry<T> {
  readonly value: T;
  readonly fetchedAtMs: number;
}

const indexCache = new Map<string, CacheEntry<LinguaArticleSummary[]>>();
const articleCache = new Map<string, CacheEntry<LinguaArticleDetail>>();
const inFlightIndex = new Map<string, Promise<LinguaArticleSummary[]>>();
const inFlightArticle = new Map<string, Promise<LinguaArticleDetail>>();

/**
 * @brief Clears in-memory Lingua caches for deterministic unit tests.
 */
export function resetLinguaCaches(): void {
  indexCache.clear();
  articleCache.clear();
  inFlightIndex.clear();
  inFlightArticle.clear();
}

/**
 * @brief Validates and normalizes a Lingua reading language track against the strict allowlist.
 * @param raw Raw language query parameter.
 * @return Allowlisted language slug (defaults to `'english'`).
 */
export function normalizeLinguaLanguage(raw?: string | null): string {
  const clean = (raw ?? 'english').trim().toLowerCase();
  return ALLOWED_LANG_SET.has(clean) ? clean : 'english';
}

/**
 * @brief Validates and normalizes the minimum CEFR level filter (`B1`..`C2`).
 * @param raw Raw level query parameter.
 * @return Validated {@link LinguaCefrLevel} (defaults to `'B1'`).
 */
export function normalizeMinCefrLevel(raw?: string | null): LinguaCefrLevel {
  const upper = (raw ?? 'B1').trim().toUpperCase();
  if (upper === 'B2' || upper === 'C1' || upper === 'C2') return upper;
  return 'B1';
}

/**
 * @brief Validates that a reading article slug is a safe lowercase URL segment (`^[a-z0-9-]+$`).
 * @param raw Raw slug string.
 * @return Sanitized slug string or null if invalid.
 */
export function sanitizeLinguaSlug(raw?: string | null): string | null {
  const clean = (raw ?? '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!clean || clean.length > 80) return null;
  return /^[a-z0-9-]+$/.test(clean) ? clean : null;
}

/**
 * @brief Decodes HTML entities and strips HTML tags cleanly, optionally preserving `<br>` line breaks.
 * @param raw Raw HTML fragment.
 * @param preserveLineBreaks When true, converts `<br>` tags to `\n`.
 * @return Clean plain text string.
 */
export function cleanLinguaHtmlText(raw: string, preserveLineBreaks = false): string {
  let text = raw;
  if (preserveLineBreaks) {
    text = text.replace(/<br\s*\/?>/gi, '\n');
  }
  text = text.replace(/<[^>]*>/g, preserveLineBreaks ? '' : ' ');
  text = text
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&rsquo;/gi, '’')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rdquo;/gi, '”')
    .replace(/&ldquo;/gi, '“')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—');

  if (preserveLineBreaks) {
    return text
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
      .join('\n')
      .trim();
  }
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * @brief Parses public reading article cards from a Lingua index page HTML and filters by `>= minLevel`.
 * @param html Raw HTML string from `https://lingua.com/<lang>/reading/`.
 * @param language Normalized reading language track.
 * @param minLevel Minimum CEFR level (`B1`..`C2`).
 * @return Deduplicated array of {@link LinguaArticleSummary} items at or above `minLevel`.
 */
export function parseLinguaIndexHtml(
  html: string,
  language = 'english',
  minLevel: LinguaCefrLevel = 'B1',
): LinguaArticleSummary[] {
  const minRank = CEFR_RANK[minLevel] ?? CEFR_RANK.B1;
  const cardMatches = html.match(/<a\s+class="lg-card[^"]*"[^>]*href="[^"]+"[^>]*>[\s\S]*?<\/a>/gi) ?? [];
  const results: LinguaArticleSummary[] = [];
  const seenSlugs = new Set<string>();

  for (const card of cardMatches) {
    const hrefMatch = /href="([^"]+)"/i.exec(card);
    const rawHref = hrefMatch?.[1] ?? '';
    if (!rawHref || /premium|login|register|subscribe/i.test(rawHref)) {
      continue;
    }
    if (/lg-card__lock|lg-badge--premium|lock-icon/i.test(card)) {
      continue;
    }

    // Extract last path segment as slug (handles both "supermarket/" and "/english/reading/supermarket/")
    const segments = rawHref.split('/').filter(Boolean);
    const slug = sanitizeLinguaSlug(segments[segments.length - 1]);
    if (!slug || seenSlugs.has(slug)) {
      continue;
    }

    const levelRaw = cleanLinguaHtmlText(
      /class="lg-card__level"[^>]*>([\s\S]*?)<\/span>/i.exec(card)?.[1] ?? '',
    ).toUpperCase();
    const rank = CEFR_RANK[levelRaw] ?? 0;
    if (rank < minRank) {
      continue;
    }

    const title = cleanLinguaHtmlText(
      /class="lg-card__title-text"[^>]*>([\s\S]*?)<\/span>/i.exec(card)?.[1] ?? '',
    );
    if (!title) continue;

    const subtitle = cleanLinguaHtmlText(
      /class="lg-card__sub"[^>]*>([\s\S]*?)<\/span>/i.exec(card)?.[1] ?? '',
    );

    seenSlugs.add(slug);
    results.push({
      slug,
      url: `https://lingua.com/${language}/reading/${slug}/`,
      title,
      subtitle,
      level: levelRaw as LinguaCefrLevel,
      language,
      isPopular: /lg-badge--popular/i.test(card),
    });
  }

  return results;
}

/**
 * @brief Extracts clean reading passage, metadata, and self-practice questions from a Lingua article HTML page.
 * @param html Raw HTML document from `https://lingua.com/<lang>/reading/<slug>/`.
 * @param slug Validated article slug.
 * @param language Validated language track.
 * @param fallbackLevel Optional CEFR level known from the index page.
 * @return Parsed {@link LinguaArticleDetail}.
 */
export function parseLinguaArticleHtml(
  html: string,
  slug: string,
  language = 'english',
  fallbackLevel: LinguaCefrLevel = 'B1',
): LinguaArticleDetail {
  const summarySection =
    /<div\s+class="content\s+lg-read__summary"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1] ?? '';
  const summary = cleanLinguaHtmlText(summarySection);

  const textStartIdx = html.indexOf('class="lg-read__text"');
  let textScope = textStartIdx >= 0 ? html.slice(textStartIdx) : html;
  const endMarkers = ['class="player-box', 'id="lg-read-quiz"', 'class="lg-read__quiz'];
  for (const marker of endMarkers) {
    const markerIdx = textScope.indexOf(marker);
    if (markerIdx > 0) {
      textScope = textScope.slice(0, markerIdx);
    }
  }

  const rawTitle =
    /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(textScope)?.[1] ??
    /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ??
    slug.replace(/-/g, ' ');
  const title = cleanLinguaHtmlText(rawTitle) || slug;

  const wordCountMatch = /(\d+\s+words?)/i.exec(textScope);
  const wordCountText = wordCountMatch ? wordCountMatch[1] : '';

  const levelMatch =
    /class="[^"]*level[^"]*"[^>]*>\s*(B1|B2|C1|C2)\s*</i.exec(html) ??
    /\b(B1|B2|C1|C2)\b/.exec(
      cleanLinguaHtmlText(/class="lg-read__head"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1] ?? ''),
    );
  const level = (levelMatch?.[1]?.toUpperCase() as LinguaCefrLevel | undefined) ?? fallbackLevel;

  const pMatches = textScope.match(/<p[^>]*>[\s\S]*?<\/p>/gi) ?? [];
  const paragraphs = pMatches
    .map((p) => cleanLinguaHtmlText(p, true))
    .filter((p) => p.length > 0 && !/Don’t just read|Order Premium/i.test(p));

  const questions: LinguaQuizQuestion[] = [];
  const quizStartIdx = html.indexOf('<div class="question-box">');
  if (quizStartIdx >= 0) {
    const quizSection = html.slice(quizStartIdx);
    const boxChunks = quizSection.split('<div class="question-box">').slice(1);
    for (const chunk of boxChunks) {
      const qNumRaw = /class="question-number"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk)?.[1] ?? '';
      const qPromptRaw = /class="question"[^>]*>([\s\S]*?)<\/div>/i.exec(chunk)?.[1] ?? '';
      const prompt = cleanLinguaHtmlText(qPromptRaw);
      if (!prompt) continue;

      const optionMatches =
        chunk.match(/<div[^>]*class="answer[^"]*"[^>]*>[\s\S]*?<\/div>/gi) ?? [];
      const options: Array<{ key: string; text: string }> = [];
      for (const optHtml of optionMatches) {
        const keyRaw = /class="mc_number"[^>]*>([\s\S]*?)<\/span>/i.exec(optHtml)?.[1] ?? '';
        const key = cleanLinguaHtmlText(keyRaw).toLowerCase() || String.fromCharCode(97 + options.length);
        const withoutKey = optHtml.replace(/<span\s+class="mc_number"[^>]*>[\s\S]*?<\/span>/i, '');
        const text = cleanLinguaHtmlText(withoutKey);
        if (text) {
          options.push({ key, text });
        }
      }

      const num = Number.parseInt(cleanLinguaHtmlText(qNumRaw), 10);
      questions.push({
        number: Number.isFinite(num) ? num : questions.length + 1,
        prompt,
        options,
      });
    }
  }

  return {
    slug,
    url: `https://lingua.com/${language}/reading/${slug}/`,
    language,
    title,
    level,
    summary,
    wordCountText,
    paragraphs,
    questions,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * @brief Fetches and caches all public B1+ reading articles for a given Lingua language track.
 * @param languageRaw Language track (defaults to `'english'`).
 * @param minLevelRaw Minimum CEFR level (`B1`..`C2`).
 * @param forceFresh When true, bypasses the 10-minute isolate cache.
 * @return Filtered list of {@link LinguaArticleSummary} items plus source URL.
 */
export async function fetchLinguaArticles(
  languageRaw?: string | null,
  minLevelRaw?: string | null,
  forceFresh = false,
): Promise<{
  readonly language: string;
  readonly minLevel: LinguaCefrLevel;
  readonly sourceUrl: string;
  readonly articles: LinguaArticleSummary[];
  readonly cachedAt: string;
}> {
  const language = normalizeLinguaLanguage(languageRaw);
  const minLevel = normalizeMinCefrLevel(minLevelRaw);
  const sourceUrl = `https://lingua.com/${language}/reading/`;
  const cacheKey = `${language}:all_b1_plus`;
  const now = Date.now();

  const cached = indexCache.get(cacheKey);
  const filterByLevel = (items: LinguaArticleSummary[]) => {
    const minRank = CEFR_RANK[minLevel] ?? CEFR_RANK.B1;
    return items.filter((item) => (CEFR_RANK[item.level] ?? 0) >= minRank);
  };

  if (!forceFresh && cached && now - cached.fetchedAtMs < INDEX_CACHE_TTL_MS) {
    return {
      language,
      minLevel,
      sourceUrl,
      articles: filterByLevel(cached.value),
      cachedAt: new Date(cached.fetchedAtMs).toISOString(),
    };
  }

  let task = !forceFresh ? inFlightIndex.get(cacheKey) : undefined;
  if (!task) {
    task = (async () => {
      const res = await fetch(sourceUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AveroVerseReader/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Lingua upstream returned HTTP ${res.status}`);
      }
      const html = await res.text();
      const parsed = parseLinguaIndexHtml(html, language, 'B1');
      indexCache.set(cacheKey, { value: parsed, fetchedAtMs: Date.now() });
      return parsed;
    })();

    if (!forceFresh) {
      inFlightIndex.set(cacheKey, task);
    }
  }

  try {
    const allB1Plus = await task;
    const entry = indexCache.get(cacheKey);
    return {
      language,
      minLevel,
      sourceUrl,
      articles: filterByLevel(allB1Plus),
      cachedAt: new Date(entry?.fetchedAtMs ?? Date.now()).toISOString(),
    };
  } finally {
    inFlightIndex.delete(cacheKey);
  }
}

/**
 * @brief Fetches and parses a single public Lingua reading article for direct in-page display.
 * @param languageRaw Language track (defaults to `'english'`).
 * @param slugRaw Target article slug.
 * @param forceFresh When true, bypasses the 15-minute article cache.
 * @return Parsed {@link LinguaArticleDetail}.
 * @throws Error when slug is invalid or upstream fetch fails.
 */
export async function fetchLinguaArticleDetail(
  languageRaw?: string | null,
  slugRaw?: string | null,
  forceFresh = false,
): Promise<LinguaArticleDetail> {
  const language = normalizeLinguaLanguage(languageRaw);
  const slug = sanitizeLinguaSlug(slugRaw);
  if (!slug) {
    throw new Error('Invalid article slug.');
  }

  const cacheKey = `${language}:${slug}`;
  const now = Date.now();
  const cached = articleCache.get(cacheKey);
  if (!forceFresh && cached && now - cached.fetchedAtMs < ARTICLE_CACHE_TTL_MS) {
    return cached.value;
  }

  const cachedIndex = indexCache.get(`${language}:all_b1_plus`);
  const matchedMeta = cachedIndex?.value.find((a) => a.slug === slug);
  const fallbackLevel: LinguaCefrLevel = matchedMeta?.level ?? 'B1';

  let task = !forceFresh ? inFlightArticle.get(cacheKey) : undefined;
  if (!task) {
    task = (async () => {
      const targetUrl = `https://lingua.com/${language}/reading/${slug}/`;
      const res = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AveroVerseReader/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        throw new Error(`Lingua article returned HTTP ${res.status}`);
      }
      const html = await res.text();
      const parsed = parseLinguaArticleHtml(html, slug, language, fallbackLevel);
      articleCache.set(cacheKey, { value: parsed, fetchedAtMs: Date.now() });
      return parsed;
    })();

    if (!forceFresh) {
      inFlightArticle.set(cacheKey, task);
    }
  }

  try {
    return await task;
  } finally {
    inFlightArticle.delete(cacheKey);
  }
}
