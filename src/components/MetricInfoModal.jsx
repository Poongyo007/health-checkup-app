import { X, BookOpen, AlertCircle, HeartPulse, ShieldCheck } from 'lucide-react';
import { getMetricExplanation } from '../data/metricInfo';

const STATUS_BADGE = {
  정상: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  주의: 'bg-amber-50 text-amber-700 border-amber-200',
  경계: 'bg-amber-50 text-amber-700 border-amber-200',
  추적관찰: 'bg-blue-50 text-blue-700 border-blue-200',
  이상: 'bg-red-50 text-red-700 border-red-200',
  질환의심: 'bg-red-50 text-red-700 border-red-200',
};

export default function MetricInfoModal({ item, onClose }) {
  if (!item) return null;

  const info = getMetricExplanation(item);
  const hasValue = item.displayValue !== undefined && item.displayValue !== null && item.displayValue !== '';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-start justify-between gap-2 bg-slate-50/70">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {item.category && (
                <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                  {item.category}
                </span>
              )}
              {item.status && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    STATUS_BADGE[item.status] || 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {item.status}
                </span>
              )}
            </div>
            <h2 className="text-base font-extrabold text-slate-900 mt-1 break-keep">
              {item.name || info.title}
            </h2>
            {info.title && item.name && info.title !== item.name && (
              <p className="text-[11px] text-slate-500">{info.title}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 본문 */}
        <div className="p-4 overflow-y-auto space-y-3.5 text-xs">
          {/* 내 최근 수치 또는 소견 요약 (전달된 경우) */}
          {(hasValue || item.finding) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
              <div className="text-[11px] font-bold text-slate-500">내 검진 결과</div>
              {hasValue && (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-base font-extrabold text-slate-900">
                    {String(item.displayValue)}{' '}
                    <span className="text-xs font-medium text-slate-500">{item.unit || ''}</span>
                  </span>
                  {item.refText && (
                    <span className="text-[11px] text-slate-500">참고치: {item.refText}</span>
                  )}
                </div>
              )}
              {item.finding && (
                <p className="text-slate-700 leading-relaxed">{item.finding}</p>
              )}
            </div>
          )}

          {/* 쉬운 설명 */}
          <div className="space-y-1">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-blue-700">
              <BookOpen className="w-4 h-4" /> 어떤 검사인가요?
            </h3>
            <p className="text-slate-700 leading-relaxed bg-blue-50/50 border border-blue-100 rounded-xl p-3">
              {info.summary}
            </p>
          </div>

          {/* 이상 수치/소견의 의미 */}
          <div className="space-y-1">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
              <AlertCircle className="w-4 h-4" /> 수치가 높거나 이상이 나오면?
            </h3>
            <p className="text-slate-700 leading-relaxed bg-amber-50/50 border border-amber-100 rounded-xl p-3">
              {info.meaning}
            </p>
          </div>

          {/* 관련 질환 */}
          {Array.isArray(info.diseases) && info.diseases.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-rose-700">
                <HeartPulse className="w-4 h-4" /> 주요 관련 질환
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {info.diseases.map((disease) => (
                  <span
                    key={disease}
                    className="px-2.5 py-1 bg-rose-50 text-rose-700 border border-rose-200 rounded-full text-[11px] font-semibold"
                  >
                    {disease}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 생활 관리 팁 */}
          <div className="space-y-1">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <ShieldCheck className="w-4 h-4" /> 관리 및 확인 팁
            </h3>
            <p className="text-slate-700 leading-relaxed bg-emerald-50/50 border border-emerald-100 rounded-xl p-3">
              {info.tips}
            </p>
          </div>

          <p className="text-[10px] text-slate-400 text-center pt-1">
            ※ 본 설명은 검진 이해를 돕기 위한 일반 정보이며, 정확한 진단은 담당 의사와 상담하세요.
          </p>
        </div>

        {/* 하단 닫기 버튼 */}
        <div className="p-3 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}