import { useState, useMemo } from 'react';
import {
  Search,
  TrendingUp,
  TrendingDown,
  Minus,
  Stethoscope,
  AlertCircle,
  RotateCcw,
  LineChart,
  Info,
  X,
  BookOpen,
  HeartPulse,
  ShieldCheck,
} from 'lucide-react';
import MetricInfoModal from './MetricInfoModal';
import { getMetricExplanation } from '../data/metricInfo';

const MAX_COMPARE_YEARS = 5;

const STATUS_BADGE = {
  정상: 'bg-emerald-50 text-emerald-700',
  주의: 'bg-amber-50 text-amber-700',
  경계: 'bg-amber-50 text-amber-700',
  추적관찰: 'bg-blue-50 text-blue-700',
  이상: 'bg-red-50 text-red-700',
  질환의심: 'bg-red-50 text-red-700',
};

const CELL_TONE = {
  정상: 'text-slate-800',
  주의: 'text-amber-700 bg-amber-50/70 font-bold',
  경계: 'text-amber-700 bg-amber-50/70 font-bold',
  추적관찰: 'text-blue-700 bg-blue-50/70 font-bold',
  이상: 'text-red-600 bg-red-50/70 font-bold',
  질환의심: 'text-red-600 bg-red-50/70 font-bold',
};

function getPointColor(status) {
  const s = String(status || '정상');
  if (s === '이상' || s === '질환의심') return '#dc2626';
  if (s === '주의' || s === '경계') return '#d97706';
  if (s === '추적관찰') return '#2563eb';
  return '#059669';
}

// 연도비교 표에서 항목 클릭 시 띄우는 추이 그래프 + 항목 설명 팝업
function MetricTrendModal({ row, allCheckups, onClose }) {
  const [modalTab, setModalTab] = useState('chart'); // 'chart' | 'info'

  const history = useMemo(() => {
    if (!row) return [];
    const sorted = [...(allCheckups || [])].sort((a, b) => {
      const yDiff = (a.meta?.year || 0) - (b.meta?.year || 0);
      if (yDiff !== 0) return yDiff;
      return String(a.meta?.date || '').localeCompare(String(b.meta?.date || ''));
    });

    const list = [];
    for (const c of sorted) {
      const found = (c.metrics || []).find((m) => (m.code || m.name) === row.key);
      if (found) {
        const num =
          typeof found.numericValue === 'number' && !Number.isNaN(found.numericValue)
            ? found.numericValue
            : null;
        list.push({
          checkupId: c.id,
          year: c.meta?.year,
          date: c.meta?.date || `${c.meta?.year}`,
          hospital: c.meta?.hospital || '검진기관 미상',
          item: found,
          num,
        });
      }
    }
    return list;
  }, [row, allCheckups]);

  if (!row) return null;

  const latestRecord = history[history.length - 1];
  const latestItem = latestRecord?.item || { name: row.name, category: row.category, unit: row.unit };
  const numericPoints = history.filter((h) => h.num !== null);
  const info = getMetricExplanation(latestItem);

  const refMin = typeof latestItem.refMin === 'number' ? latestItem.refMin : null;
  const refMax = typeof latestItem.refMax === 'number' ? latestItem.refMax : null;

  // SVG 그래프 좌표 계산
  const svgW = 460;
  const svgH = 220;
  const padL = 44;
  const padR = 24;
  const padT = 26;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  let minVal = 0;
  let maxVal = 100;
  let yMin = 0;
  let yMax = 100;

  if (numericPoints.length > 0) {
    const vals = numericPoints.map((p) => p.num);
    minVal = Math.min(...vals);
    maxVal = Math.max(...vals);

    const boundCandidates = [...vals];
    if (refMin !== null) boundCandidates.push(refMin);
    if (refMax !== null) boundCandidates.push(refMax);
    const bMin = Math.min(...boundCandidates);
    const bMax = Math.max(...boundCandidates);
    const range = bMax - bMin;
    const margin = range === 0 ? Math.max(Math.abs(bMax) * 0.2, 5) : range * 0.2;
    yMin = bMin - margin;
    yMax = bMax + margin;
  }

  const getX = (idx) => {
    if (numericPoints.length <= 1) return padL + plotW / 2;
    return padL + (idx / (numericPoints.length - 1)) * plotW;
  };

  const getY = (val) => {
    if (yMax === yMin) return padT + plotH / 2;
    return padT + ((yMax - val) / (yMax - yMin)) * plotH;
  };

  const polylinePoints = numericPoints
    .map((pt, idx) => `${getX(idx).toFixed(1)},${getY(pt.num).toFixed(1)}`)
    .join(' ');

  // 정상 참고치 음영 영역 계산
  let refBandTop = null;
  let refBandBottom = null;
  if (numericPoints.length > 0 && (refMin !== null || refMax !== null)) {
    const rawTop = refMax !== null ? getY(refMax) : padT;
    const rawBottom = refMin !== null ? getY(refMin) : padT + plotH;
    refBandTop = Math.max(padT, Math.min(padT + plotH, rawTop));
    refBandBottom = Math.max(padT, Math.min(padT + plotH, rawBottom));
  }

  const totalSpanDelta =
    numericPoints.length >= 2
      ? Number((numericPoints[numericPoints.length - 1].num - numericPoints[0].num).toFixed(2))
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
                {row.category}
              </span>
              {latestItem.status && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    STATUS_BADGE[latestItem.status] || 'bg-slate-100 text-slate-600'
                  }`}
                >
                  최신: {latestItem.status}
                </span>
              )}
            </div>
            <h2 className="text-base font-extrabold text-slate-900 mt-1 break-keep">
              {row.name}{' '}
              {row.unit && <span className="text-xs font-medium text-slate-400">({row.unit})</span>}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 팝업 내부 탭 전환: 연도별 추이 그래프 / 항목 쉬운 설명 */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex gap-2 bg-white">
          <button
            type="button"
            onClick={() => setModalTab('chart')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              modalTab === 'chart'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <LineChart className="w-4 h-4" /> 연도별 추이 그래프 ({history.length}회)
          </button>
          <button
            type="button"
            onClick={() => setModalTab('info')}
            className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              modalTab === 'info'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4" /> 항목 설명 · 관련 질병
          </button>
        </div>

        {/* 본문 */}
        <div className="p-4 overflow-y-auto space-y-4">
          {modalTab === 'chart' ? (
            <>
              {/* 핵심 수치 요약 스트립 */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">
                    최신 ({latestRecord?.year || '-'}년)
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {latestItem.displayValue || '-'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">전체 증감</div>
                  <div
                    className={`text-sm font-extrabold mt-0.5 ${
                      totalSpanDelta > 0
                        ? 'text-rose-600'
                        : totalSpanDelta < 0
                        ? 'text-sky-600'
                        : 'text-slate-700'
                    }`}
                  >
                    {totalSpanDelta !== null
                      ? totalSpanDelta > 0
                        ? `+${totalSpanDelta}`
                        : String(totalSpanDelta)
                      : '-'}
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div className="text-[10px] font-semibold text-slate-500">정상 참고치</div>
                  <div className="text-xs font-bold text-emerald-700 mt-1 truncate">
                    {latestItem.refText || '미기재'}
                  </div>
                </div>
              </div>

              {/* 반응형 SVG 추이 그래프 */}
              {numericPoints.length > 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-bold text-slate-700">
                      연도별 수치 변화 ({numericPoints[0].year}년 ~{' '}
                      {numericPoints[numericPoints.length - 1].year}년)
                    </span>
                    {refBandTop !== null && refBandBottom !== null && refBandBottom > refBandTop && (
                      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-100 border border-emerald-300 inline-block" />
                        정상 참고 구간
                      </span>
                    )}
                  </div>

                  <svg
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    className="w-full h-auto overflow-visible select-none"
                  >
                    {/* 가로 눈금선 3단계 */}
                    {[0, 0.5, 1].map((ratio) => {
                      const y = padT + ratio * plotH;
                      const val = yMax - ratio * (yMax - yMin);
                      return (
                        <g key={ratio}>
                          <line
                            x1={padL}
                            y1={y}
                            x2={svgW - padR}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={padL - 6}
                            y={y + 4}
                            textAnchor="end"
                            fontSize="10"
                            fill="#94a3b8"
                          >
                            {Number(val.toFixed(1))}
                          </text>
                        </g>
                      );
                    })}

                    {/* 정상 참고치 음영 구간 */}
                    {refBandTop !== null &&
                      refBandBottom !== null &&
                      refBandBottom > refBandTop && (
                        <rect
                          x={padL}
                          y={refBandTop}
                          width={plotW}
                          height={refBandBottom - refBandTop}
                          fill="#10b981"
                          fillOpacity="0.12"
                          rx="4"
                        />
                      )}

                    {/* 연결선 */}
                    {numericPoints.length >= 2 && (
                      <polyline
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={polylinePoints}
                      />
                    )}

                    {/* 데이터 포인트 + 수치 + 연도 */}
                    {numericPoints.map((pt, idx) => {
                      const cx = getX(idx);
                      const cy = getY(pt.num);
                      const dotColor = getPointColor(pt.item.status);
                      return (
                        <g key={pt.checkupId}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r="5.5"
                            fill="#ffffff"
                            stroke={dotColor}
                            strokeWidth="3"
                          />
                          <text
                            x={cx}
                            y={cy - 11}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="700"
                            fill="#0f172a"
                          >
                            {pt.item.displayValue}
                          </text>
                          <text
                            x={cx}
                            y={svgH - 10}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="600"
                            fill="#64748b"
                          >
                            {pt.year}년
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {numericPoints.length >= 2 && (
                    <div className="text-[11px] text-slate-400 text-right">
                      최저 <strong className="text-slate-600">{minVal}</strong> · 최고{' '}
                      <strong className="text-slate-600">{maxVal}</strong> {row.unit}
                    </div>
                  )}
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
                  문자형 판정 항목(예: 음성·정상 등)으로 그래프 대신 아래 연도별 이력을 확인하세요.
                </div>
              )}

              {/* 연도별 상세 이력 표 */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-600">연도별 상세 기록</div>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                  {[...history].reverse().map((rec, idx, arr) => {
                    const prevRec = arr[idx + 1];
                    const stepDelta =
                      rec.num !== null && prevRec?.num !== null && prevRec !== undefined
                        ? Number((rec.num - prevRec.num).toFixed(2))
                        : null;
                    return (
                      <div
                        key={rec.checkupId}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs bg-white"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {rec.year}년{' '}
                            <span className="text-[11px] font-normal text-slate-400">
                              ({rec.date})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">{rec.hospital}</div>
                        </div>
                        <div className="text-right flex items-center gap-2">
                          {stepDelta !== null && stepDelta !== 0 && (
                            <span
                              className={`text-[10px] font-bold ${
                                stepDelta > 0 ? 'text-rose-500' : 'text-sky-600'
                              }`}
                            >
                              {stepDelta > 0 ? `+${stepDelta}` : stepDelta}
                            </span>
                          )}
                          <span className="font-extrabold text-slate-900">
                            {rec.item.displayValue} {rec.item.unit}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              STATUS_BADGE[rec.item.status] || 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {rec.item.status || '정상'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* 항목 쉬운 설명 탭 */
            <div className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <h3 className="flex items-center gap-1.5 font-bold text-blue-700">
                  <BookOpen className="w-4 h-4" /> 어떤 검사인가요?
                </h3>
                <p className="text-slate-700 leading-relaxed bg-blue-50/50 border border-blue-100 rounded-xl p-3">
                  {info.summary}
                </p>
              </div>

              <div className="space-y-1">
                <h3 className="flex items-center gap-1.5 font-bold text-amber-700">
                  <AlertCircle className="w-4 h-4" /> 수치가 높거나 이상이 나오면?
                </h3>
                <p className="text-slate-700 leading-relaxed bg-amber-50/50 border border-amber-100 rounded-xl p-3">
                  {info.meaning}
                </p>
              </div>

              {Array.isArray(info.diseases) && info.diseases.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="flex items-center gap-1.5 font-bold text-rose-700">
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

              <div className="space-y-1">
                <h3 className="flex items-center gap-1.5 font-bold text-emerald-700">
                  <ShieldCheck className="w-4 h-4" /> 관리 및 확인 팁
                </h3>
                <p className="text-slate-700 leading-relaxed bg-emerald-50/50 border border-emerald-100 rounded-xl p-3">
                  {info.tips}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 닫기 */}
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

export default function CompareView({ checkups }) {
  const [selectedIds, setSelectedIds] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'changed' | 'procedures'
  const [deltaMode, setDeltaMode] = useState('prev'); // 'prev' | 'span'
  const [limitNotice, setLimitNotice] = useState('');
  const [trendModalRow, setTrendModalRow] = useState(null);
  const [infoModalItem, setInfoModalItem] = useState(null);

  const effectiveIds = useMemo(() => {
    const validSet = new Set(checkups.map((c) => c.id));
    if (selectedIds === null) {
      return checkups.slice(0, MAX_COMPARE_YEARS).map((c) => c.id);
    }
    const filtered = selectedIds.filter((id) => validSet.has(id));
    if (filtered.length === 0) {
      return checkups.slice(0, MAX_COMPARE_YEARS).map((c) => c.id);
    }
    return filtered.slice(0, MAX_COMPARE_YEARS);
  }, [checkups, selectedIds]);

  const activeCheckups = useMemo(() => {
    const idSet = new Set(effectiveIds);
    return checkups
      .filter((c) => idSet.has(c.id))
      .sort((a, b) => {
        const yDiff = (a.meta?.year || 0) - (b.meta?.year || 0);
        if (yDiff !== 0) return yDiff;
        return String(a.meta?.date || '').localeCompare(String(b.meta?.date || ''));
      });
  }, [checkups, effectiveIds]);

  const toggleYear = (id) => {
    setLimitNotice('');
    const current = effectiveIds;
    if (current.includes(id)) {
      if (current.length <= 2) {
        setLimitNotice('최소 2개 연도는 선택되어 있어야 비교할 수 있습니다.');
        return;
      }
      setSelectedIds(current.filter((item) => item !== id));
    } else {
      if (current.length >= MAX_COMPARE_YEARS) {
        setLimitNotice(`최대 ${MAX_COMPARE_YEARS}개년까지 비교할 수 있습니다. 기존 연도를 해제 후 선택하세요.`);
        return;
      }
      setSelectedIds([...current, id]);
    }
  };

  const resetToRecentFive = () => {
    setLimitNotice('');
    setSelectedIds(null);
  };

  const comparedMetrics = useMemo(() => {
    if (activeCheckups.length < 2) return [];

    const maps = activeCheckups.map((c) => {
      const mMap = new Map();
      for (const m of c.metrics || []) {
        mMap.set(m.code || m.name, m);
      }
      return mMap;
    });

    const allKeys = [];
    const seen = new Set();
    for (let i = maps.length - 1; i >= 0; i -= 1) {
      for (const key of maps[i].keys()) {
        if (!seen.has(key)) {
          seen.add(key);
          allKeys.push(key);
        }
      }
    }

    return allKeys.map((key) => {
      const entries = activeCheckups.map((c, idx) => {
        const item = maps[idx].get(key) || null;
        const num =
          typeof item?.numericValue === 'number' && !Number.isNaN(item.numericValue)
            ? item.numericValue
            : null;
        return {
          checkupId: c.id,
          year: c.meta?.year,
          item,
          num,
        };
      });

      const latestItem = [...entries].reverse().find((e) => e.item)?.item;
      const numericEntries = entries.filter((e) => e.num !== null);

      let delta = null;
      let deltaRange = '';
      if (numericEntries.length >= 2) {
        const endEntry = numericEntries[numericEntries.length - 1];
        const startEntry =
          deltaMode === 'span'
            ? numericEntries[0]
            : numericEntries[numericEntries.length - 2];
        delta = Number((endEntry.num - startEntry.num).toFixed(2));
        deltaRange = `${String(startEntry.year).slice(-2)}→${String(endEntry.year).slice(-2)}`;
      }

      const validItems = entries.map((e) => e.item).filter(Boolean);
      const hasAbnormal = validItems.some((it) => it.status && it.status !== '정상');
      const statusSet = new Set(validItems.map((it) => it.status || '정상'));
      const statusChanged = statusSet.size > 1;
      const valueSet = new Set(validItems.map((it) => String(it.displayValue ?? '-')));
      const valueChanged = (delta !== null && delta !== 0) || valueSet.size > 1;

      return {
        key,
        name: latestItem?.name || key,
        category: latestItem?.category || '기타',
        unit: latestItem?.unit || '',
        entries,
        delta,
        deltaRange,
        statusChanged,
        hasAbnormal,
        isNotable: statusChanged || hasAbnormal || valueChanged,
      };
    });
  }, [activeCheckups, deltaMode]);

  const comparedProcedures = useMemo(() => {
    if (activeCheckups.length < 2) return [];

    const maps = activeCheckups.map((c) => {
      const pMap = new Map();
      for (const p of c.procedures || []) {
        pMap.set(p.code || p.name, p);
      }
      return pMap;
    });

    const allKeys = [];
    const seen = new Set();
    for (let i = maps.length - 1; i >= 0; i -= 1) {
      for (const key of maps[i].keys()) {
        if (!seen.has(key)) {
          seen.add(key);
          allKeys.push(key);
        }
      }
    }

    return allKeys.map((key) => {
      const records = activeCheckups.map((c, idx) => ({
        checkupId: c.id,
        year: c.meta?.year,
        date: c.meta?.date,
        item: maps[idx].get(key) || null,
      }));
      const latestItem = [...records].reverse().find((r) => r.item)?.item;
      return {
        key,
        name: latestItem?.name || key,
        category: latestItem?.category || '영상',
        latestItem,
        records,
      };
    });
  }, [activeCheckups]);

  if (checkups.length < 2) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center space-y-2">
        <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
        <p className="text-sm font-bold text-slate-700">연도 비교는 최소 2개년 기록이 필요합니다.</p>
        <p className="text-xs text-slate-500">PDF를 2개 연도 이상 추가하거나 상단 [샘플넣기]를 눌러보세요.</p>
      </div>
    );
  }

  const query = searchTerm.trim().toLowerCase();

  const filteredMetrics = comparedMetrics.filter((row) => {
    if (filterMode === 'procedures') return false;
    if (filterMode === 'changed' && !row.isNotable) return false;
    if (!query) return true;
    return (
      row.name.toLowerCase().includes(query) ||
      row.category.toLowerCase().includes(query)
    );
  });

  const filteredProcedures = comparedProcedures.filter((row) => {
    if (!query) return true;
    return (
      row.name.toLowerCase().includes(query) ||
      row.records.some((r) => String(r.item?.finding || '').toLowerCase().includes(query))
    );
  });

  return (
    <div className="space-y-4">
      {/* 비교 연도 다중 선택 바 */}
      <section className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-slate-800">
            비교 연도 선택{' '}
            <span className="text-blue-600">
              ({activeCheckups.length}/{Math.min(checkups.length, MAX_COMPARE_YEARS)}개년)
            </span>
          </div>
          {checkups.length > MAX_COMPARE_YEARS && (
            <button
              type="button"
              onClick={resetToRecentFive}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-blue-600"
            >
              <RotateCcw className="w-3 h-3" /> 최근 5개년
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {checkups.map((c) => {
            const isSelected = effectiveIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleYear(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border ${
                  isSelected
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {c.meta?.year}년
              </button>
            );
          })}
        </div>

        {limitNotice && (
          <p className="text-[11px] text-amber-700 bg-amber-50 rounded-lg px-2.5 py-1.5 font-medium">
            {limitNotice}
          </p>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px]">
          <span className="text-slate-500 font-medium">우측 증감(Delta) 기준</span>
          <div className="flex bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setDeltaMode('prev')}
              className={`px-2 py-1 rounded-md font-bold transition-colors ${
                deltaMode === 'prev' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              직전 대비
            </button>
            <button
              type="button"
              onClick={() => setDeltaMode('span')}
              className={`px-2 py-1 rounded-md font-bold transition-colors ${
                deltaMode === 'span' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              기간 전체
            </button>
          </div>
        </div>
      </section>

      {/* 검색 & 필터 */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="비교할 항목 검색 (예: 혈당, LDL, 초음파)"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'all', label: `전체 (${comparedMetrics.length + comparedProcedures.length})` },
            { id: 'changed', label: '변화·주의 항목' },
            { id: 'procedures', label: `내시경·영상 (${comparedProcedures.length})` },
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
      </div>

      {/* 수치 항목 다개년 비교 표 (행 클릭 시 그래프 + 항목 설명 팝업) */}
      {filteredMetrics.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-3 py-1.5 bg-blue-50/70 border-b border-blue-100 text-[11px] text-blue-700 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 font-semibold">
              <LineChart className="w-3.5 h-3.5 shrink-0" />
              항목을 누르면 연도별 추이 그래프와 쉬운 설명이 팝업으로 열립니다.
            </span>
            {activeCheckups.length >= 3 && (
              <span className="font-bold shrink-0 sm:hidden">← 스크롤 →</span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="sticky left-0 z-10 bg-slate-50 text-left px-3 py-2.5 min-w-[126px] max-w-[160px] border-r border-slate-200">
                    항목 (클릭: 그래프)
                  </th>
                  {activeCheckups.map((c, idx) => {
                    const isLatest = idx === activeCheckups.length - 1;
                    return (
                      <th
                        key={c.id}
                        className={`text-right px-2.5 py-2.5 min-w-[62px] whitespace-nowrap ${
                          isLatest ? 'text-blue-700 bg-blue-50/40' : ''
                        }`}
                      >
                        {c.meta?.year}년
                      </th>
                    );
                  })}
                  <th className="text-right px-3 py-2.5 min-w-[74px] whitespace-nowrap border-l border-slate-200">
                    {deltaMode === 'span' ? '기간증감' : '직전증감'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMetrics.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => setTrendModalRow(row)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                  >
                    <td className="sticky left-0 z-10 bg-white group-hover:bg-blue-50/40 px-3 py-2.5 border-r border-slate-100 align-middle">
                      <div className="flex items-center gap-1 font-bold text-slate-900 group-hover:text-blue-700 leading-tight break-keep">
                        <span>{row.name}</span>
                        <LineChart className="w-3 h-3 text-blue-400 shrink-0" />
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {row.unit || row.category}
                      </div>
                    </td>

                    {row.entries.map((entry, idx) => {
                      const isLatest = idx === row.entries.length - 1;
                      const status = entry.item?.status || '정상';
                      const tone = entry.item
                        ? CELL_TONE[status] || 'text-slate-800'
                        : 'text-slate-300';

                      return (
                        <td
                          key={entry.checkupId}
                          className={`text-right px-2.5 py-2.5 whitespace-nowrap align-middle ${tone} ${
                            isLatest && status === '정상'
                              ? 'bg-blue-50/20 font-bold text-slate-900'
                              : ''
                          }`}
                        >
                          <div>{entry.item ? String(entry.item.displayValue ?? '-') : '-'}</div>
                          {entry.item && status !== '정상' && (
                            <div className="text-[9px] font-semibold opacity-80 leading-none mt-0.5">
                              {status}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="text-right px-3 py-2.5 whitespace-nowrap border-l border-slate-100 align-middle">
                      {row.delta !== null ? (
                        <div className="inline-flex flex-col items-end">
                          <span
                            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-bold text-[11px] ${
                              row.delta > 0
                                ? 'bg-rose-50 text-rose-600'
                                : row.delta < 0
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {row.delta > 0 ? (
                              <TrendingUp className="w-3 h-3" />
                            ) : row.delta < 0 ? (
                              <TrendingDown className="w-3 h-3" />
                            ) : (
                              <Minus className="w-3 h-3" />
                            )}
                            {row.delta > 0 ? `+${row.delta}` : row.delta}
                          </span>
                          <span className="text-[9px] text-slate-400 mt-0.5">{row.deltaRange}</span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 내시경·영상 소견 다개년 타임라인 비교 카드 */}
      {filteredProcedures.length > 0 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-500 px-1">
            <Stethoscope className="w-3.5 h-3.5" /> 내시경 · 영상 소견 비교 ({activeCheckups.length}개년)
          </h3>
          {filteredProcedures.map((proc) => (
            <div key={proc.key} className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-2">
              <button
                type="button"
                onClick={() =>
                  setInfoModalItem(
                    proc.latestItem || { name: proc.name, category: proc.category }
                  )
                }
                className="flex items-center gap-1.5 text-left group"
              >
                <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium">
                  {proc.category}
                </span>
                <span className="font-bold text-sm text-slate-900 group-hover:text-blue-600 underline decoration-slate-300 underline-offset-2">
                  {proc.name}
                </span>
                <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600" />
              </button>

              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {[...proc.records].reverse().map((rec) => (
                  <div key={rec.checkupId} className="py-2 flex items-start gap-2.5 text-xs">
                    <span className="font-bold text-slate-700 shrink-0 w-11 pt-0.5">
                      {rec.year}년
                    </span>
                    <div className="flex-1 min-w-0">
                      {rec.item ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                STATUS_BADGE[rec.item.status] || 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {rec.item.status || '확인'}
                            </span>
                            {rec.item.recommendation && (
                              <span className="text-[11px] text-blue-600 font-medium">
                                {rec.item.recommendation}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-700 leading-relaxed">{rec.item.finding}</p>
                        </div>
                      ) : (
                        <span className="text-slate-400">해당 연도 미실시</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 수치 항목 클릭 시 추이 그래프 + 설명 팝업 */}
      <MetricTrendModal
        row={trendModalRow}
        allCheckups={checkups}
        onClose={() => setTrendModalRow(null)}
      />

      {/* 내시경·영상 항목 클릭 시 설명 팝업 */}
      <MetricInfoModal item={infoModalItem} onClose={() => setInfoModalItem(null)} />
    </div>
  );
}