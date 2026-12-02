/**
 * @file src/pages/Lingua.tsx
 * @brief Visual Studio 2026-native Lingua.com B1+ In-Page Reader with Web Speech TTS and self-practice comprehension questions.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  LinguaArticleDetail,
  LinguaArticleSummary,
  LinguaCefrLevel,
} from '../../shared/types';
import { fetchLinguaArticle, fetchLinguaArticles } from '../services/workerApi';
import { UiIcon } from '../components/StealthPrimitives';
import { StealthText } from '../utils/stealthText';

export const LINGUA_HOME_URL = 'https://lingua.com/home/';

const LINGUA_LANGUAGE = 'english';
const LINGUA_TTS_LANG = 'en-US';
const READ_SLUGS_STORAGE_KEY = 'averoverse_lingua_read_slugs_v1';

type LevelFilter = 'ALL' | 'B1' | 'B2' | 'C1';
type FontSizePreset = 'sm' | 'md' | 'lg';

/**
 * @brief Normalizes a user-supplied URL and restricts it to safe HTTPS links on lingua.com.
 * @param rawUrl Candidate URL input string.
 * @return Validated HTTPS URL string on lingua.com, or fallback LINGUA_HOME_URL.
 */
export function normalizeLinguaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return LINGUA_HOME_URL;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'lingua.com' || parsed.hostname.endsWith('.lingua.com'))
    ) {
      return parsed.toString();
    }
  } catch {
    // Fall back safely to Lingua Home
  }
  return LINGUA_HOME_URL;
}

/**
 * @brief Returns DaisyUI badge color classes matching a CEFR proficiency level.
 * @param level CEFR level string.
 * @return Tailwind/DaisyUI badge class string.
 */
function getLevelBadgeClass(level: LinguaCefrLevel): string {
  switch (level) {
    case 'B1':
      return 'badge-info';
    case 'B2':
      return 'badge-warning';
    case 'C1':
    case 'C2':
      return 'badge-secondary';
  }
}

/**
 * @brief Renders the Lingua B1+ In-Page Reader workspace inside EditorWell.
 * @return Lingua React JSX element.
 */
export function Lingua() {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [articles, setArticles] = useState<LinguaArticleSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [article, setArticle] = useState<LinguaArticleDetail | null>(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [articleError, setArticleError] = useState<string | null>(null);

  const [fontSize, setFontSize] = useState<FontSizePreset>('md');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});

  const [readSlugs, setReadSlugs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(READ_SLUGS_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as string[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(READ_SLUGS_STORAGE_KEY, JSON.stringify(readSlugs));
    } catch {
      // Ignore storage quota errors
    }
  }, [readSlugs]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  /**
   * @brief Loads a single B1+ article from the Worker API and displays it directly inside the reader pane.
   */
  const openArticle = useCallback(async (slug: string, forceFresh = false) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
    setSelectedSlug(slug);
    setSelectedAnswers({});
    setArticleLoading(true);
    setArticleError(null);
    try {
      const detail = await fetchLinguaArticle(LINGUA_LANGUAGE, slug, forceFresh);
      setArticle(detail);
    } catch (err) {
      setArticleError(err instanceof Error ? err.message : 'Không thể tải bài viết.');
    } finally {
      setArticleLoading(false);
    }
  }, []);

  /**
   * @brief Loads the list of public English B1+ articles from Lingua via Worker API.
   */
  const loadArticles = useCallback(
    async (forceFresh = false) => {
      setListLoading(true);
      setListError(null);
      try {
        const res = await fetchLinguaArticles(LINGUA_LANGUAGE, 'B1', forceFresh);
        setArticles(res.articles);
        if (res.articles.length > 0) {
          void openArticle(res.articles[0].slug, forceFresh);
        } else {
          setSelectedSlug(null);
          setArticle(null);
        }
      } catch (err) {
        setListError(err instanceof Error ? err.message : 'Không thể tải danh sách bài viết B1+.');
      } finally {
        setListLoading(false);
      }
    },
    [openArticle],
  );

  useEffect(() => {
    void loadArticles(false);
  }, [loadArticles]);

  const filteredArticles = useMemo(() => {
    if (levelFilter === 'ALL') return articles;
    return articles.filter((item) => item.level === levelFilter);
  }, [articles, levelFilter]);

  const levelCounts = useMemo(() => {
    const counts = { B1: 0, B2: 0, C1: 0 };
    for (const a of articles) {
      if (a.level === 'B1') counts.B1 += 1;
      else if (a.level === 'B2') counts.B2 += 1;
      else counts.C1 += 1;
    }
    return counts;
  }, [articles]);

  /**
   * @brief Toggles browser Web Speech TTS playback for the active article passage.
   */
  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !article) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const text = [article.title, ...article.paragraphs].join('. ');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = LINGUA_TTS_LANG;
    utterance.rate = 0.95;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  /**
   * @brief Marks or unmarks the active article slug as completed in localStorage.
   */
  const toggleReadMarker = (slug: string) => {
    const key = `${LINGUA_LANGUAGE}:${slug}`;
    setReadSlugs((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const isCurrentRead = selectedSlug ? readSlugs.includes(`${LINGUA_LANGUAGE}:${selectedSlug}`) : false;
  const passageTextClass =
    fontSize === 'lg' ? 'text-[15px] leading-7' : fontSize === 'sm' ? 'text-xs leading-6' : 'text-sm leading-7';

  return (
    <div className="flex h-full flex-col overflow-hidden bg-base-100 text-base-content">
      {/* Main 2-Column Layout */}
      <div className="grid flex-1 min-h-0 grid-cols-1 lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* Column 1: B1+ Filter Pills + Article Directory */}
        <aside className="lg:col-span-4 flex flex-col min-h-56 lg:min-h-0 border-b lg:border-b-0 lg:border-r border-base-300 bg-base-200/40">
          <div className="flex flex-wrap items-center justify-between gap-1.5 p-2 border-b border-base-300 bg-base-200/70">
            <div className="join">
              {(
                [
                  { id: 'ALL', label: `B1+ (${articles.length})` },
                  { id: 'B1', label: `B1 (${levelCounts.B1})` },
                  { id: 'B2', label: `B2 (${levelCounts.B2})` },
                  { id: 'C1', label: `C1 (${levelCounts.C1})` },
                ] as const
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setLevelFilter(lvl.id)}
                  className={`btn btn-xs h-7 min-h-0 join-item px-2 text-[11px] ${
                    levelFilter === lvl.id ? 'btn-primary' : 'btn-ghost bg-base-100'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void loadArticles(true)}
              disabled={listLoading}
              className="btn btn-ghost btn-xs h-7 gap-1 px-2 text-[11px]"
              title="Làm mới danh sách bài viết từ Lingua.com"
            >
              <UiIcon icon={RefreshCw} ascii="[~]" className={`h-3.5 w-3.5 ${listLoading ? 'animate-spin' : ''}`} />
              <span>Tải lại</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-base-300/60">
            {listLoading && articles.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs opacity-70">
                <UiIcon icon={Loader2} ascii="[...]" className="h-4 w-4 animate-spin text-primary" />
                <span>Đang tải bài viết B1+ từ Lingua...</span>
              </div>
            ) : listError ? (
              <div className="p-3 text-xs text-error space-y-2">
                <div>{listError}</div>
                <button
                  type="button"
                  onClick={() => void loadArticles(true)}
                  className="btn btn-xs btn-outline btn-error"
                >
                  Thử lại
                </button>
              </div>
            ) : filteredArticles.length === 0 ? (
              <div className="p-4 text-center text-xs opacity-60">
                Không có bài viết nào ở cấp độ này.
              </div>
            ) : (
              filteredArticles.map((item) => {
                const active = item.slug === selectedSlug;
                const isDone = readSlugs.includes(`${LINGUA_LANGUAGE}:${item.slug}`);
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => void openArticle(item.slug)}
                    className={`w-full text-left px-3 py-2 transition-colors ${
                      active ? 'bg-primary/15 border-l-2 border-l-primary' : 'hover:bg-base-300/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-0.5">
                      <div className="flex items-center gap-1">
                        <span className={`badge badge-xs font-semibold ${getLevelBadgeClass(item.level)}`}>
                          {item.level}
                        </span>
                        {item.isPopular && (
                          <span className="badge badge-xs badge-ghost gap-0.5 text-[10px]">
                            <UiIcon icon={Sparkles} ascii="*" className="h-2.5 w-2.5 text-warning" />
                            Hot
                          </span>
                        )}
                      </div>
                      {isDone && <UiIcon icon={CheckCircle2} ascii="[OK]" className="h-3.5 w-3.5 text-success shrink-0" />}
                    </div>
                    <div className="text-xs font-semibold leading-snug line-clamp-1">{item.title}</div>
                    {item.subtitle && (
                      <div className="text-[11px] text-base-content/65 line-clamp-1">{item.subtitle}</div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Column 2: In-Page Reading View */}
        <section className="lg:col-span-8 flex flex-col min-h-80 lg:min-h-0 bg-base-100">
          {articleLoading ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-xs opacity-70">
              <UiIcon icon={Loader2} ascii="[...]" className="h-5 w-5 animate-spin text-primary" />
              <span>Đang phân tích nội dung bài viết...</span>
            </div>
          ) : articleError ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs">
              <div className="text-error font-medium">{articleError}</div>
              {selectedSlug && (
                <button
                  type="button"
                  onClick={() => void openArticle(selectedSlug, true)}
                  className="btn btn-xs btn-primary"
                >
                  Tải lại bài viết
                </button>
              )}
            </div>
          ) : !article ? (
            <div className="flex flex-1 items-center justify-center p-6 text-xs opacity-60">
              Chọn một bài viết B1+ ở danh sách bên trái để đọc ngay tại đây.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 select-text">
              {/* Article Header & Controls */}
              <div className="space-y-2 border-b border-base-300 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`badge badge-sm font-bold ${getLevelBadgeClass(article.level)}`}>
                      {article.level}
                    </span>
                    {article.wordCountText && (
                      <span className="text-xs text-base-content/65">{article.wordCountText}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="join">
                      {(['sm', 'md', 'lg'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setFontSize(sz)}
                          className={`btn btn-xs join-item ${
                            fontSize === sz ? 'btn-primary' : 'btn-ghost bg-base-200'
                          }`}
                          title={`Cỡ chữ ${sz.toUpperCase()}`}
                        >
                          {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleSpeech}
                      className={`btn btn-xs gap-1 ${isSpeaking ? 'btn-warning' : 'btn-outline'}`}
                      title="Đọc to bằng giọng trình duyệt (Web Speech TTS)"
                    >
                      {isSpeaking ? (
                        <UiIcon icon={VolumeX} ascii="[M]" className="h-3.5 w-3.5" />
                      ) : (
                        <UiIcon icon={Volume2} ascii="[TTS]" className="h-3.5 w-3.5" />
                      )}
                      <span>{isSpeaking ? 'Dừng đọc' : 'Đọc TTS'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleReadMarker(article.slug)}
                      className={`btn btn-xs gap-1 ${isCurrentRead ? 'btn-success' : 'btn-ghost border border-base-300'}`}
                    >
                      <UiIcon icon={CheckCircle2} ascii="[OK]" className="h-3.5 w-3.5" />
                      <span>{isCurrentRead ? 'Đã đọc' : 'Đánh dấu đọc'}</span>
                    </button>

                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-ghost btn-xs gap-1 opacity-75 hover:opacity-100"
                      title="Mở trang gốc trên Lingua.com"
                    >
                      <UiIcon icon={ExternalLink} ascii="[↗]" className="h-3 w-3" />
                      <span>Nguồn</span>
                    </a>
                  </div>
                </div>

                <h1 className="text-lg font-bold text-base-content">{article.title}</h1>
                {article.summary && (
                  <p className="rounded-sm border-l-2 border-primary/70 bg-base-200/60 px-3 py-2 text-xs text-base-content/80">
                    {article.summary}
                  </p>
                )}
              </div>

              {/* Passage Paragraphs */}
              <article className={`max-w-3xl space-y-3 ${passageTextClass}`}>
                {article.paragraphs.length === 0 ? (
                  <div className="text-xs opacity-65">Không trích xuất được đoạn văn nào từ trang này.</div>
                ) : (
                  article.paragraphs.map((para, pIdx) => (
                    <p key={pIdx} className="whitespace-pre-line text-base-content/95">
                      {para}
                    </p>
                  ))
                )}
              </article>

              {/* Self-Practice Questions */}
              {article.questions.length > 0 && (
                <div className="mt-6 max-w-3xl border-t border-base-300 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold flex items-center gap-1.5">
                      <UiIcon icon={HelpCircle} ascii="[?]" className="h-4 w-4 text-accent" />
                      <span><StealthText text={`Câu hỏi đọc hiểu (${article.questions.length} câu — tự luyện)`} /></span>
                    </h2>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-primary hover:underline"
                    >
                      <StealthText text="Chấm điểm trực tiếp trên Lingua.com →" />
                    </a>
                  </div>

                  <div className="space-y-2.5">
                    {article.questions.map((q) => {
                      const chosen = selectedAnswers[q.number];
                      return (
                        <div
                          key={q.number}
                          className="rounded-box border border-base-300 bg-base-200/40 p-3 space-y-2 text-xs"
                        >
                          <div className="font-semibold">
                            {q.number}. {q.prompt}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {q.options.map((opt) => {
                              const isSelected = chosen === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() =>
                                    setSelectedAnswers((prev) => ({ ...prev, [q.number]: opt.key }))
                                  }
                                  className={`flex items-start gap-1.5 rounded-sm border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                    isSelected
                                      ? 'border-primary bg-primary/15 text-primary font-medium'
                                      : 'border-base-300 bg-base-100 hover:bg-base-300/40'
                                  }`}
                                >
                                  <span className="font-mono uppercase opacity-70">{opt.key})</span>
                                  <span>{opt.text}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
