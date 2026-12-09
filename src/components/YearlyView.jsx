import { useState, useMemo } from 'react';
import {
  Calendar,
  Building2,
  Search,
  Info,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  Stethoscope,
  Activity,
  FileText,
  Sparkles,
} from 'lucide-react';
import MetricInfoModal from './MetricInfoModal';

const STATUS_STYLE = {
  정상: { badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500' },
  주의: { badge: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-500' },
  경계: { badge: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-500' },
  추적관찰: { badge: 'bg-blue-50 text-blue-700 border-blue-200', bar: 'bg-blue-500' },
  이상: { badge: 'bg-red-50 text-red-700 border-red-200', bar: 'bg-red-500' },
  질환의심: { badge: 'bg-red-50 text-red-700 border-red-200', bar: 'bg-red-500' },
};

// 연도별 요약 핵심 4대 지표 자동 탐색 규칙
const KEY_INDICATOR_RULES = [
  { label: 'BMI', keywords: ['체질량', 'bmi'] },
  { label: '혈압', keywords: ['수축기', '혈압', 'sbp', 'bp'] },
  { label: '공복혈당', keywords: ['공복혈당', '혈당', 'glucose', 'fbs'] },
  { label: '당화혈색소', keywords: ['당화혈색소', 'hba1c'] },
  { label: 'LDL 콜레스테롤', keywords: ['ldl', '저밀도'] },
  { label: '간기능(ALT)', keywords: ['alt', 'gpt'] },
  { label: '체중', keywords: ['체중', 'weight'] },
];

function classifyStatus(status) {
  const s = String(status || '정상').trim();
  if (s === '이상' || s === '질환의심') return 'abnormal';
  if (s === '추적관찰') return 'follow';
  if (s === '주의' || s === '경계') return 'caution';
  return 'normal';
}

export default function YearlyView({ checkups }) {
  const [selectedId, setSelectedId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'abnormal' | 'procedures'
  const [infoModalItem, setInfoModalItem] = useState(null);

  const activeCheckup = useMemo(() => {
    if (!checkups || checkups.length === 0) return null;
    return checkups.find((c) => c.id === selectedId) || checkups[0];
  }, [checkups, selectedId]);

  // 직전 연도 검진 기록 (전년 대비 증감 계산용)
  const prevCheckup = useMemo(() => {
    if (!activeCheckup || !checkups || checkups.length < 2) return null;
    const idx = checkups.findIndex((c) => c.id === activeCheckup.id);
    if (idx === -1 || idx >= checkups.length - 1) return null;
    return checkups[idx + 1];
  }, [checkups, activeCheckup]);

  const prevMetricMap = useMemo(() => {
    const map = new Map();
    for (const m of prevCheckup?.metrics || []) {
      map.set(m.code || m.name, m);
    }
    return map;
  }, [prevCheckup]);

  // 연도별 상세 통계 집계
  const summaryStats = useMemo(() => {
    if (!activeCheckup) return null;
    const metrics = activeCheckup.metrics || [];
    const procedures = activeCheckup.procedures || [];
    const allItems = [...metrics, ...procedures];

    let normal = 0;
    let caution = 0;
    let follow = 0;
    let abnormal = 0;
    const notableItems = [];

    for (const item of allItems) {
      const bucket = classifyStatus(item.status);
      if (bucket === 'normal') normal += 1;
      else if (bucket === 'caution') {
        caution += 1;
        notableItems.push({ ...item, bucket });
      } else if (bucket === 'follow') {
        follow += 1;
        notableItems.push({ ...item, bucket });
      } else {
        abnormal += 1;
        notableItems.push({ ...item, bucket });
      }
    }

    const total = allItems.length || 1;

    // 핵심 4대 지표 추출
    const keyCards = [];
    const usedKeys = new Set();
    for (const rule of KEY_INDICATOR_RULES) {
      if (keyCards.length >= 4) break;
      const found = metrics.find((m) => {
        const key = m.code || m.name;
        if (usedKeys.has(key)) return false;
        const text = `${m.name || ''} ${m.rawName || ''} ${m.code || ''}`.toLowerCase();
        return rule.keywords.some((kw) => text.includes(kw));
      });
      if (found) {
        const key = found.code || found.name;
        usedKeys.add(key);
        const prev = prevMetricMap.get(key);
        let delta = null;
        if (
          typeof found.numericValue === 'number' &&
          typeof prev?.numericValue === 'number'
        ) {
          delta = Number((found.numericValue - prev.numericValue).toFixed(2));
        }
        keyCards.push({ ...found, shortLabel: rule.label, delta });
      }
    }

    // 이상 -> 추적관찰 -> 주의 순 정렬
    const rank = { abnormal: 0, follow: 1, caution: 2 };
    notableItems.sort((a, b) => (rank[a.bucket] ?? 9) - (rank[b.bucket] ?? 9));

    return {
      totalAll: allItems.length,
      metricCount: metrics.length,
      procCount: procedures.length,
      normal,
      caution,
      follow,
      abnormal,
      normalPct: Math.round((normal / total) * 100),
      cautionPct: Math.round((caution / total) * 100),
      followPct: Math.round((follow / total) * 100),
      abnormalPct: Math.round((abnormal / total) * 100),
      notableItems,
      keyCards,
    };
  }, [activeCheckup, prevMetricMap]);

  if (!activeCheckup || !summaryStats) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-2">
        <Calendar className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-bold text-slate-700">저장된 연도별 검진 기록이 없습니다.</p>
        <p className="text-xs text-slate-500">PDF를 추가하거나 상단 [샘플넣기]를 눌러 시작해 보세요.</p>
      </div>
    );
  }

  const query = searchTerm.trim().toLowerCase();

  const filteredProcedures = (activeCheckup.procedures || []).filter((p) => {
    if (filterMode === 'abnormal' && classifyStatus(p.status) === 'normal') return false;
    if (!query) return true;
    return (
      String(p.name || '').toLowerCase().includes(query) ||
      String(p.category || '').toLowerCase().includes(query) ||
      String(p.finding || '').toLowerCase().includes(query)
    );
  });

  const filteredMetrics = (activeCheckup.metrics || []).filter((m) => {
    if (filterMode === 'procedures') return false;
    if (filterMode === 'abnormal' && classifyStatus(m.status) === 'normal') return false;
    if (!query) return true;
    return (
      String(m.name || '').toLowerCase().includes(query) ||
      String(m.rawName || '').toLowerCase().includes(query) ||
      String(m.category || '').toLowerCase().includes(query)
    );
  });

  // 카테고리별 그룹화
  const groupedMetrics = filteredMetrics.reduce((acc, m) => {
    const cat = m.category || '기타';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(m);
    return acc;
  }, {});

  const nonNormalCount = summaryStats.caution + summaryStats.follow + summaryStats.abnormal;

  return (
    <div className="space-y-4">
      {/* 1. 연도 선택 탭 */}
      <div className="flex flex-wrap gap-1.5">
        {checkups.map((c) => {
          const isSelected = c.id === activeCheckup.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                isSelected
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {c.meta?.year}년
            </button>
          );
        })}
      </div>

      {/* 2. 연도별 정밀 요약 대시보드 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4">
        {/* 상단 메타 정보 */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-extrabold text-slate-900">
                {activeCheckup.meta?.year}년 건강검진 리포트
              </h2>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                총 {summaryStats.totalAll}개 항목
              </span>
            </div>
            <div className="flex items-center gap-3 mt-1 text-xs text-slate-500 flex-wrap">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {activeCheckup.meta?.date || '-'}
              </span>
              <span className="flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                {activeCheckup.meta?.hospital || '검진기관 미상'}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold text-slate-400">정상 비율</div>
            <div className="text-xl font-extrabold text-emerald-600">
              {summaryStats.normalPct}%
            </div>
          </div>
        </div>

        {/* 상태 비율 누적 막대 + 클릭 가능한 4대 카운트 */}
        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
            {summaryStats.normal > 0 && (
              <div
                style={{ width: `${(summaryStats.normal / summaryStats.totalAll) * 100}%` }}
                className="bg-emerald-500 h-full"
              />
            )}
            {summaryStats.caution > 0 && (
              <div
                style={{ width: `${(summaryStats.caution / summaryStats.totalAll) * 100}%` }}
                className="bg-amber-400 h-full"
              />
            )}
            {summaryStats.follow > 0 && (
              <div
                style={{ width: `${(summaryStats.follow / summaryStats.totalAll) * 100}%` }}
                className="bg-blue-500 h-full"
              />
            )}
            {summaryStats.abnormal > 0 && (
              <div
                style={{ width: `${(summaryStats.abnormal / summaryStats.totalAll) * 100}%` }}
                className="bg-red-500 h-full"
              />
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className="bg-emerald-50/70 border border-emerald-100 rounded-xl py-1.5 px-1"
            >
              <div className="text-[10px] font-semibold text-emerald-700">정상</div>
              <div className="text-sm font-extrabold text-emerald-800">{summaryStats.normal}</div>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('abnormal')}
              className="bg-amber-50/70 border border-amber-100 rounded-xl py-1.5 px-1"
            >
              <div className="text-[10px] font-semibold text-amber-700">주의·경계</div>
              <div className="text-sm font-extrabold text-amber-800">{summaryStats.caution}</div>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('abnormal')}
              className="bg-blue-50/70 border border-blue-100 rounded-xl py-1.5 px-1"
            >
              <div className="text-[10px] font-semibold text-blue-700">추적관찰</div>
              <div className="text-sm font-extrabold text-blue-800">{summaryStats.follow}</div>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('abnormal')}
              className="bg-red-50/70 border border-red-100 rounded-xl py-1.5 px-1"
            >
              <div className="text-[10px] font-semibold text-red-700">이상·의심</div>
              <div className="text-sm font-extrabold text-red-700">{summaryStats.abnormal}</div>
            </button>
          </div>
        </div>

        {/* 핵심 4대 건강 지표 미니 카드 (전년 대비 증감 포함) */}
        {summaryStats.keyCards.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span className="flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-blue-600" /> 핵심 건강 지표 요약
              </span>
              {prevCheckup && (
                <span className="text-[10px] font-normal text-slate-400">
                  {prevCheckup.meta?.year}년 대비 변화
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {summaryStats.keyCards.map((item) => {
                const st = STATUS_STYLE[item.status] || STATUS_STYLE['정상'];
                return (
                  <button
                    key={item.code || item.name}
                    type="button"
                    onClick={() => setInfoModalItem(item)}
                    className="text-left bg-slate-50 hover:bg-blue-50/40 border border-slate-200 rounded-xl p-2.5 transition-colors space-y-1"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-slate-600 truncate">
                        {item.shortLabel}
                      </span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${st.badge}`}>
                        {item.status || '정상'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-base font-extrabold text-slate-900">
                        {item.displayValue}
                      </span>
                      <span className="text-[10px] text-slate-400 truncate">{item.unit}</span>
                    </div>
                    {item.delta !== null && (
                      <div
                        className={`text-[10px] font-bold flex items-center gap-0.5 ${
                          item.delta > 0
                            ? 'text-rose-600'
                            : item.delta < 0
                            ? 'text-sky-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {item.delta > 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : item.delta < 0 ? (
                          <TrendingDown className="w-3 h-3" />
                        ) : (
                          <Minus className="w-3 h-3" />
                        )}
                        {item.delta > 0 ? `+${item.delta}` : item.delta}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 주의·이상·추적관찰 항목 원클릭 모아보기 */}
        {summaryStats.notableItems.length > 0 && (
          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                관심 · 주의 필요 항목 ({summaryStats.notableItems.length}건)
              </span>
              <span className="text-[10px] text-amber-700">클릭 시 쉬운 설명</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {summaryStats.notableItems.map((item, idx) => {
                const isRed = item.bucket === 'abnormal';
                const isBlue = item.bucket === 'follow';
                return (
                  <button
                    key={`${item.code || item.name}_${idx}`}
                    type="button"
                    onClick={() => setInfoModalItem(item)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 transition-colors ${
                      isRed
                        ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                        : isBlue
                        ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                        : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-100/60'
                    }`}
                  >
                    <span>{item.name}</span>
                    {item.displayValue && (
                      <span className="opacity-75 font-semibold">({item.displayValue})</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 종합 소견 */}
        {activeCheckup.meta?.summary && (
          <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-3 space-y-1">
            <div className="flex items-center gap-1 text-xs font-bold text-blue-800">
              <Sparkles className="w-3.5 h-3.5" /> 종합 판정 및 의사 소견 요약
            </div>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
              {activeCheckup.meta.summary}
            </p>
          </div>
        )}
      </section>

      {/* 3. 검색 및 필터 바 */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="항목명·카테고리·소견 검색 (예: 심전도, 혈당, 간)"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex gap-1.5">
            {[
              { id: 'all', label: `전체 (${summaryStats.totalAll})` },
              { id: 'abnormal', label: `주의·이상 (${nonNormalCount})` },
              { id: 'procedures', label: `내시경·영상 (${summaryStats.procCount})` },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterMode(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  filterMode === btn.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-600 border border-slate-200'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-400">항목명 클릭 시 상세 설명</span>
        </div>
      </div>

      {/* 4. 내시경 · 영상 소견 카드 */}
      {filteredProcedures.length > 0 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-500 px-1">
            <Stethoscope className="w-3.5 h-3.5" /> 내시경 · 영상 검사 ({filteredProcedures.length}건)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredProcedures.map((proc, idx) => {
              const st = STATUS_STYLE[proc.status] || STATUS_STYLE['정상'];
              return (
                <div
                  key={`${proc.code || proc.name}_${idx}`}
                  className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setInfoModalItem(proc)}
                      className="flex items-center gap-1.5 text-left group min-w-0"
                    >
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold shrink-0">
                        {proc.category || '영상'}
                      </span>
                      <span className="text-sm font-bold text-slate-900 group-hover:text-blue-600 underline decoration-slate-300 underline-offset-2 truncate">
                        {proc.name}
                      </span>
                      <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                    </button>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${st.badge}`}>
                      {proc.status || '정상'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{proc.finding}</p>
                  {proc.recommendation && (
                    <p className="text-[11px] text-blue-700 bg-blue-50/70 rounded-lg px-2.5 py-1.5 font-medium">
                      권고: {proc.recommendation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. 카테고리별 수치 검사 항목 */}
      {Object.keys(groupedMetrics).length > 0 && (
        <section className="space-y-3">
          {Object.entries(groupedMetrics).map(([category, items]) => (
            <div key={category} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700">
                  <FileText className="w-3.5 h-3.5 text-blue-600" /> {category}
                </h3>
                <span className="text-[11px] text-slate-400">{items.length}개 항목</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-slate-100">
                {items.map((m, idx) => {
                  const st = STATUS_STYLE[m.status] || STATUS_STYLE['정상'];
                  const prev = prevMetricMap.get(m.code || m.name);
                  let delta = null;
                  if (
                    typeof m.numericValue === 'number' &&
                    typeof prev?.numericValue === 'number'
                  ) {
                    delta = Number((m.numericValue - prev.numericValue).toFixed(2));
                  }

                  return (
                    <div
                      key={`${m.code || m.name}_${idx}`}
                      className="bg-white px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setInfoModalItem(m)}
                          className="inline-flex items-center gap-1 text-left group max-w-full"
                        >
                          <span className="text-xs font-bold text-slate-900 group-hover:text-blue-600 underline decoration-slate-300 underline-offset-2 truncate">
                            {m.name}
                          </span>
                          <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                        </button>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                          {m.refText ? <span>참고치: {m.refText}</span> : <span>참고치 미기재</span>}
                          {delta !== null && delta !== 0 && (
                            <span
                              className={`font-bold ${
                                delta > 0 ? 'text-rose-500' : 'text-sky-600'
                              }`}
                            >
                              (전년 대비 {delta > 0 ? `+${delta}` : delta})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                        <div className="text-sm font-extrabold text-slate-900">
                          {m.displayValue}{' '}
                          <span className="text-[11px] font-normal text-slate-400">{m.unit}</span>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${st.badge}`}>
                          {m.status || '정상'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 항목 상세 설명 모달 */}
      <MetricInfoModal item={infoModalItem} onClose={() => setInfoModalItem(null)} />
    </div>
  );
}