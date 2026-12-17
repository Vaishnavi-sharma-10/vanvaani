import { Info } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { translations } from '../i18n/translations';

export function MewariNoticeBanner() {
  const { language, setLanguage } = useApp();
  if (language !== 'mwr') return null;
  const t = translations.mwr;

  return (
    <div
      role="status"
      className="bg-[#E7A64B]/15 border border-[#E7A64B]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6"
    >
      <div className="flex items-start gap-3">
        <Info className="w-5 h-5 text-[#7A4B08] shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold text-[#202824]">{t.mewariNoticeTitle}</p>
          <p className="text-xs text-[#202824]/80 mt-0.5 leading-relaxed">{t.mewariNoticeBody}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setLanguage('hi')}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white border border-[#202824]/15 text-[#202824] hover:bg-[#F6F5EF] transition-colors whitespace-nowrap shrink-0"
        >
          Switch to हिन्दी
        </button>
        <button
          type="button"
          onClick={() => setLanguage('en')}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#153C32] text-white hover:bg-[#0F2D25] transition-colors whitespace-nowrap shrink-0"
        >
          Switch to English
        </button>
      </div>
    </div>
  );
}
