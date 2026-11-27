import { useLanguage, useUiLanguage, type Language } from '../i18n';

const OPTIONS: Array<{ code: Language; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'ko', label: '한국어' },
];

/** Compact EN / 한국어 toggle. The choice is persisted per browser. */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const lang = useUiLanguage();
  const setLang = useLanguage((s) => s.setLang);
  return (
    <div className={`inline-flex overflow-hidden rounded-lg border border-white/15 bg-ink-900/70 ${className}`} role="group" aria-label="Language">
      {OPTIONS.map((option) => (
        <button
          key={option.code}
          type="button"
          onClick={() => setLang(option.code)}
          aria-pressed={lang === option.code}
          className={`px-2 py-1 text-[10px] font-semibold uppercase tracking-wide transition ${
            lang === option.code ? 'bg-brand-500 text-ink-900' : 'text-slate-400 hover:text-white'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
