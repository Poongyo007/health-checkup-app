import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import { Search, Star, GitMerge, TrendingUp, X, Check } from 'lucide-react';
import { db } from '../db/database';

const STATUS_BADGE = {
  정상: 'bg-emerald-50 text-emerald-700',
  주의: 'bg-amber-50 text-amber-700',
  경계: 'bg-amber-50 text-amber-700',
  추적관찰: 'bg-blue-50 text-blue-700',
  이상: 'bg-red-50 text-red-700',
  질환의심: 'bg-red-50 text-red-700',
};

export default function TrendChart({ checkups }) {
  const [selectedCode, setSelectedCode] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyPinned, setOnlyPinned] = useState(false);

  // 항목 수동 병합 모달 상태
  const [showMergeBox, setShowMergeBox] = useState(false);
  const [mergeSource, setMergeSource] = useState('');
  const [mergeTarget, setMergeTarget] = useState('');

  // 로컬 DB에 저장된 즐겨찾기(Pin) 항목 조회
  const pinnedSetting = useLiveQuery(() => db.settings.get('pinnedMetrics'), []);
  const pinnedCodes = useMemo(() => pinnedSetting?.value || [], [pinnedSetting]);

  // 전체 연도의 모든 수치·정성 항목을 표준 코드(code) 기준으로 통합 집계
  const metricCatalog = useMemo(() => {
    const sortedAsc = [...checkups].sort((a, b) => (a.meta?.year || 0) - (b.meta?.year || 0));
    const map = new Map();

    for (const checkup of sortedAsc) {
      const year = checkup.meta?.year;
      const date = checkup.meta?.date || `${year}`;
      const hospital = checkup.meta?.hospital || '';

      for (const m of checkup.metrics || []) {
        const key = m.code || m.name;
        if (!key) continue;

        const numVal =
          typeof m.numericValue === 'number' && !Number.isNaN(m.numericValue)
            ? m.numericValue
            : null;

        if (!map.has(key)) {
          map.set(key, {
            code: key,
            name: m.name,
            category: m.category || '기타',
            unit: m.unit || '',
            refText: m.refText || '',
            refMin: m.refMin ?? null,
            refMax: m.refMax ?? null,
            points: [],
          });
        }

        const entry = map.get(key);
        // 최신 연도의 이름·단위·참고치로 업데이트
        entry.name = m.name || entry.name;
        entry.category = m.category || entry.category;
        entry.unit = m.unit || entry.unit;
        entry.refText = m.refText || entry.refText;
        if (m.refMin != null) entry.refMin = m.refMin;
        if (m.refMax != null) entry.refMax = m.refMax;

        entry.points.push({
          year,
          date,
          hospital,
          value: numVal,
          displayValue: String(m.displayValue ?? '-'),
          status: m.status || '정상',
        });
      }
    }

    return Array.from(map.values())
      .map((item) => {
        const latest = item.points[item.points.length - 1];
        const hasNumeric = item.points.some((p) => p.value !== null);
        return {
          ...item,
          latest,
          hasNumeric,
        };
      })
      .sort((a, b) => {
        const aPinned = pinnedCodes.includes(a.code) ? 1 : 0;
        const bPinned = pinnedCodes.includes(b.code) ? 1 : 0;
        if (aPinned !== bPinned) return bPinned - aPinned;
        if (a.hasNumeric !== b.hasNumeric) return a.hasNumeric ? -1 : 1;
        return a.name.localeCompare(b.name, 'ko');
      });
  }, [checkups, pinnedCodes]);

  // 현재 선택된 항목 (기본값: 첫 번째 항목)
  const activeMetric = useMemo(() => {
    if (!metricCatalog.length) return null;
    return metricCatalog.find((m) => m.code === selectedCode) || metricCatalog[0];
  }, [metricCatalog, selectedCode]);

  // Y축 범위 계산 (정상 범위 기준선이 그래프 밖으로 잘리지 않도록 여백 부여)
  const yDomain = useMemo(() => {
    if (!activeMetric || !activeMetric.hasNumeric) return ['auto', 'auto'];
    const values = activeMetric.points.map((p) => p.value).filter((v) => v !== null);
    if (activeMetric.refMin != null) values.push(activeMetric.refMin);
    if (activeMetric.refMax != null) values.push(activeMetric.refMax);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max((max - min) * 0.15, 5);
    return [Math.max(0, Math.floor(min - pad)), Math.ceil(max + pad)];
  }, [activeMetric]);

  // 검색·즐겨찾기 필터링
  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return metricCatalog.filter((m) => {
      if (onlyPinned && !pinnedCodes.includes(m.code)) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q)
      );
    });
  }, [metricCatalog, searchTerm, onlyPinned, pinnedCodes]);

  const togglePin = async (code) => {
    const next = pinnedCodes.includes(code)
      ? pinnedCodes.filter((c) => c !== code)
      : [...pinnedCodes, code];
    await db.settings.put({ key: 'pinnedMetrics', value: next });
  };

  // 서로 다르게 추출된 두 항목 코드를 하나로 통합
  const handleMergeMetrics = async () => {
    if (!mergeSource || !mergeTarget || mergeSource === mergeTarget) return;
    const targetInfo = metricCatalog.find((m) => m.code === mergeTarget);
    if (!targetInfo) return;

    const allCheckups = await db.checkups.toArray();
    for (const c of allCheckups) {
      let modified = false;
      const updatedMetrics = (c.metrics || []).map((m) => {
        if ((m.code || m.name) === mergeSource) {
          modified = true;
          return {
            ...m,
            code: targetInfo.code,
            name: targetInfo.name,
            category: targetInfo.category || m.category,
          };
        }
        return m;
      });
      if (modified) {
        await db.checkups.update(c.id, { metrics: updatedMetrics });
      }
    }

    setSelectedCode(targetInfo.code);
    setMergeSource('');
    setMergeTarget('');
    setShowMergeBox(false);
  };

  if (!checkups.length || !activeMetric) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center text-sm text-slate-500">
        추이를 분석할 검진 데이터가 없습니다.
      </div>
    );
  }

  const isPinned = pinnedCodes.includes(activeMetric.code);

  return (
    <div className="space-y-4">
      {/* 선택된 항목 차트 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium">
                {activeMetric.category}
              </span>
              <h2 className="text-base font-bold text-slate-900">{activeMetric.name}</h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              참고치: <strong>{activeMetric.refText || '-'}</strong>
              {activeMetric.unit && ` (${activeMetric.unit})`}
            </p>
          </div>
          <button
            onClick={() => togglePin(activeMetric.code)}
            className={`p-2 rounded-xl border transition-colors ${
              isPinned
                ? 'bg-amber-50 border-amber-300 text-amber-500'
                : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-amber-500'
            }`}
            title="관심 항목 고정"
          >
            <Star className={`w-4 h-4 ${isPinned ? 'fill-amber-400' : ''}`} />
          </button>
        </div>

        {/* 수치형이면 꺾은선 그래프, 비수치형(음성/양성 등)이면 안내 문구 */}
        {activeMetric.hasNumeric ? (
          <div className="h-56 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activeMetric.points} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="year"
                  tickFormatter={(y) => `${y}년`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <YAxis domain={yDomain} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip
                  formatter={(val) => [`${val} ${activeMetric.unit}`, activeMetric.name]}
                  labelFormatter={(label) => `${label}년 검진`}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                {activeMetric.refMin != null && activeMetric.refMax != null && (
                  <ReferenceArea
                    y1={activeMetric.refMin}
                    y2={activeMetric.refMax}
                    fill="#10b981"
                    fillOpacity={0.12}
                  />
                )}
                {activeMetric.refMax != null && (
                  <ReferenceLine
                    y={activeMetric.refMax}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    label={{ value: `상한 ${activeMetric.refMax}`, position: 'insideTopRight', fontSize: 10, fill: '#b45309' }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 2 }}
                  activeDot={{ r: 7 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="bg-slate-50 rounded-xl p-4 text-center text-xs text-slate-500">
            정성 검사(음성·양성·소견) 항목입니다. 아래 연도별 이력에서 변화를 확인하세요.
          </div>
        )}

        {/* 선택 항목의 연도별 이력 표 */}
        <div className="border-t border-slate-100 pt-2 divide-y divide-slate-100">
          {[...activeMetric.points].reverse().map((p, idx) => (
            <div key={`${p.year}-${idx}`} className="py-2 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-slate-800 mr-2">{p.year}년</span>
                <span className="text-slate-400">{p.hospital}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">
                  {p.displayValue} <span className="font-normal text-slate-500">{activeMetric.unit}</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-semibold ${
                    STATUS_BADGE[p.status] || 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {p.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 검색창 + 즐겨찾기 필터 + 항목 수동 병합 버튼 */}
      <div className="space-y-2">
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="추이를 볼 항목 검색 (예: 혈압, LDL)"
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            onClick={() => setOnlyPinned((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1 shrink-0 ${
              onlyPinned
                ? 'bg-amber-50 border-amber-300 text-amber-700'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${onlyPinned ? 'fill-amber-400 text-amber-500' : ''}`} />
            관심
          </button>
          <button
            onClick={() => setShowMergeBox((v) => !v)}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1 shrink-0 ${
              showMergeBox
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-white border-slate-200 text-slate-600'
            }`}
            title="다른 이름으로 분리된 동일 검사 항목 통합"
          >
            <GitMerge className="w-3.5 h-3.5" />
            병합
          </button>
        </div>

        {/* 항목 수동 병합 패널 */}
        {showMergeBox && (
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold flex items-center gap-1.5">
                <GitMerge className="w-4 h-4 text-blue-400" /> 분리된 동일 항목 병합
              </span>
              <button onClick={() => setShowMergeBox(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-slate-300 leading-relaxed">
              병원마다 이름이 달라 별도 항목으로 쪼개진 경우, 아래에서 두 항목을 골라 하나로 합칩니다.
            </p>
            <div className="space-y-2">
              <select
                value={mergeSource}
                onChange={(e) => setMergeSource(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="">1) 합쳐질 항목 선택 (사라질 이름)</option>
                {metricCatalog.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.name} ({m.code} · {m.points.length}건)
                  </option>
                ))}
              </select>
              <select
                value={mergeTarget}
                onChange={(e) => setMergeTarget(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                <option value="">2) 기준 항목 선택 (유지할 이름)</option>
                {metricCatalog
                  .filter((m) => m.code !== mergeSource)
                  .map((m) => (
                    <option key={m.code} value={m.code}>
                      {m.name} ({m.code} · {m.points.length}건)
                    </option>
                  ))}
              </select>
              <button
                onClick={handleMergeMetrics}
                disabled={!mergeSource || !mergeTarget}
                className="w-full py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 rounded-lg font-bold flex items-center justify-center gap-1"
              >
                <Check className="w-4 h-4" /> 선택한 항목 하나로 합치기
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 항목 선택 리스트 */}
      <section className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        <div className="bg-slate-50 px-4 py-2 text-xs font-bold text-slate-600 flex justify-between">
          <span>전체 검진 항목 ({filteredCatalog.length}개)</span>
          <span className="text-slate-400 font-normal">탭하여 그래프 전환</span>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
          {filteredCatalog.map((m) => {
            const isSelected = m.code === activeMetric.code;
            const pinned = pinnedCodes.includes(m.code);
            return (
              <button
                key={m.code}
                onClick={() => setSelectedCode(m.code)}
                className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    {pinned && <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500 shrink-0" />}
                    <span className={`text-sm font-bold truncate ${isSelected ? 'text-blue-700' : 'text-slate-800'}`}>
                      {m.name}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">({m.points.length}개년)</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{m.category}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-slate-900">
                    {m.latest.displayValue}
                    {m.unit && <span className="text-[11px] font-normal text-slate-500 ml-0.5">{m.unit}</span>}
                  </div>
                  <div className="text-[11px] text-slate-400">{m.latest.year}년 최신</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}