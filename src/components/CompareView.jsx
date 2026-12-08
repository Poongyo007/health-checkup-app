import { useState, useMemo } from 'react';
import {
  Search,
  TrendingUp,
  TrendingDown,
  Minus,
  Stethoscope,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';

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

export default function CompareView({ checkups }) {
  // null이면 자동으로 최근 5개년 선택
  const [selectedIds, setSelectedIds] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'changed' | 'procedures'
  const [deltaMode, setDeltaMode] = useState('prev'); // 'prev' (직전 대비) | 'span' (기간 전체)
  const [limitNotice, setLimitNotice] = useState('');

  // 현재 유효하게 선택된 연도 ID 목록 (기본: 최신 5개년)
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

  // 표에 표시할 연도 목록 (과거 -> 최신 오름차순 정렬)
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

  // 다개년 수치 항목 병렬 매칭 및 증감(Delta) 계산
  const comparedMetrics = useMemo(() => {
    if (activeCheckups.length < 2) return [];

    const maps = activeCheckups.map((c) => {
      const mMap = new Map();
      for (const m of c.metrics || []) {
        mMap.set(m.code || m.name, m);
      }
      return mMap;
    });

    // 최신 연도 항목이 먼저 오도록 전체 키 수집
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

      // 가장 최신 기록을 대표 메타 정보로 사용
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

  // 다개년 내시경·영상 소견 병렬 매칭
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
      {/* 비교 연도 다중 선택 바 (최대 5개년) */}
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

        {/* 증감 기준 전환 */}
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

      {/* 수치 항목 다개년 비교 표 (항목 열 고정 + 가로 스크롤) */}
      {filteredMetrics.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {activeCheckups.length >= 3 && (
            <div className="px-3 py-1.5 bg-blue-50/70 border-b border-blue-100 text-[11px] text-blue-700 flex items-center justify-between">
              <span>좌우로 밀어 {activeCheckups.length}개년 수치 전체를 확인하세요.</span>
              <span className="font-bold">← 스크롤 →</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                  <th className="sticky left-0 z-10 bg-slate-50 text-left px-3 py-2.5 min-w-[116px] max-w-[130px] border-r border-slate-200">
                    항목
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
                  <tr key={row.key} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-100 align-middle">
                      <div className="font-bold text-slate-900 leading-tight break-keep">
                        {row.name}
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
                            isLatest && status === '정상' ? 'bg-blue-50/20 font-bold text-slate-900' : ''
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
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium">
                  {proc.category}
                </span>
                <span className="font-bold text-sm text-slate-900">{proc.name}</span>
              </div>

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
    </div>
  );
}