import { useState, useMemo } from 'react';
import {
  Search,
  Building2,
  Calendar,
  Stethoscope,
  AlertCircle,
  Trash2,
  Edit3,
  Check,
} from 'lucide-react';
import { db } from '../db/database';

const STATUS_STYLE = {
  정상: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  주의: 'bg-amber-50 text-amber-700 border-amber-200',
  경계: 'bg-amber-50 text-amber-700 border-amber-200',
  추적관찰: 'bg-blue-50 text-blue-700 border-blue-200',
  이상: 'bg-red-50 text-red-700 border-red-200',
  질환의심: 'bg-red-50 text-red-700 border-red-200',
};

export default function YearlyView({ checkups }) {
  const [selectedId, setSelectedId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'abnormal' | 'procedures'
  const [isEditMode, setIsEditMode] = useState(false);

  // 선택된 연도 데이터 (기본값: 가장 최신 연도)
  const activeCheckup = useMemo(() => {
    if (!checkups.length) return null;
    return checkups.find((c) => c.id === selectedId) || checkups[0];
  }, [checkups, selectedId]);

  if (!activeCheckup) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center text-sm text-slate-500">
        조회할 건강검진 데이터가 없습니다.
      </div>
    );
  }

  const query = searchTerm.trim().toLowerCase();

  // 원본 인덱스(_origIdx)를 유지한 채 수치 항목 필터링
  const indexedMetrics = (activeCheckup.metrics || []).map((m, idx) => ({
    ...m,
    _origIdx: idx,
  }));

  const filteredMetrics = indexedMetrics.filter((m) => {
    if (filterMode === 'procedures') return false;
    if (filterMode === 'abnormal' && m.status === '정상') return false;
    if (!query) return true;
    return (
      String(m.name || '').toLowerCase().includes(query) ||
      String(m.rawName || '').toLowerCase().includes(query) ||
      String(m.category || '').toLowerCase().includes(query) ||
      String(m.displayValue ?? '').toLowerCase().includes(query)
    );
  });

  // 카테고리별 그룹화
  const groupedMetrics = filteredMetrics.reduce((acc, item) => {
    const cat = item.category || '기타';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  // 원본 인덱스(_origIdx)를 유지한 채 내시경·영상 소견 필터링
  const indexedProcedures = (activeCheckup.procedures || []).map((p, idx) => ({
    ...p,
    _origIdx: idx,
  }));

  const filteredProcedures = indexedProcedures.filter((p) => {
    if (filterMode === 'abnormal' && p.status === '정상') return false;
    if (!query) return true;
    return (
      String(p.name || '').toLowerCase().includes(query) ||
      String(p.category || '').toLowerCase().includes(query) ||
      String(p.finding || '').toLowerCase().includes(query) ||
      String(p.recommendation || '').toLowerCase().includes(query)
    );
  });

  const abnormalCount =
    (activeCheckup.metrics || []).filter((m) => m.status && m.status !== '정상').length +
    (activeCheckup.procedures || []).filter((p) => p.status && p.status !== '정상').length;

  // 현재 연도 전체 삭제
  const handleDeleteYear = async () => {
    const label = `${activeCheckup.meta?.year}년 (${activeCheckup.meta?.hospital || '검진기관 미상'})`;
    if (window.confirm(`${label} 검진 기록을 삭제할까요?`)) {
      await db.checkups.delete(activeCheckup.id);
      setSelectedId(null);
      setIsEditMode(false);
    }
  };

  // 개별 수치 항목 1건 삭제
  const handleDeleteMetric = async (origIdx, metricName) => {
    if (!window.confirm(`"${metricName}" 항목을 삭제할까요?`)) return;
    const nextMetrics = (activeCheckup.metrics || []).filter((_, i) => i !== origIdx);
    await db.checkups.update(activeCheckup.id, { metrics: nextMetrics });
  };

  // 개별 내시경·영상 소견 1건 삭제
  const handleDeleteProcedure = async (origIdx, procName) => {
    if (!window.confirm(`"${procName}" 소견을 삭제할까요?`)) return;
    const nextProcedures = (activeCheckup.procedures || []).filter((_, i) => i !== origIdx);
    await db.checkups.update(activeCheckup.id, { procedures: nextProcedures });
  };

  return (
    <div className="space-y-4">
      {/* 연도 선택 가로 탭 */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {checkups.map((c) => {
          const isSelected = c.id === activeCheckup.id;
          return (
            <button
              key={c.id}
              onClick={() => {
                setSelectedId(c.id);
                setIsEditMode(false);
              }}
              className={`px-4 py-2 rounded-xl text-sm font-bold shrink-0 transition-colors ${
                isSelected
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {c.meta?.year}년
            </button>
          );
        })}
      </div>

      {/* 선택 연도 기본 정보 및 삭제/편집 제어 카드 */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="truncate">{activeCheckup.meta?.hospital || '검진기관 미상'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Calendar className="w-3.5 h-3.5" />
              검진일: {activeCheckup.meta?.date || '-'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setIsEditMode((v) => !v)}
              className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${
                isEditMode
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isEditMode ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 편집 완료
                </>
              ) : (
                <>
                  <Edit3 className="w-3.5 h-3.5" /> 항목 삭제
                </>
              )}
            </button>
            <button
              onClick={handleDeleteYear}
              className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
            >
              <Trash2 className="w-3.5 h-3.5" /> 연도 삭제
            </button>
          </div>
        </div>

        {isEditMode && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl px-3 py-2 font-medium">
            항목 부분 삭제 모드입니다. 각 항목 우측의 휴지통 아이콘을 눌러 개별 삭제하세요.
          </div>
        )}

        {activeCheckup.meta?.summary && (
          <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl leading-relaxed">
            {activeCheckup.meta.summary}
          </p>
        )}
      </div>

      {/* 검색창 & 상태 필터 */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="항목명, 카테고리, 소견 검색 (예: 콜레스테롤, 위내시경)"
            className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex gap-1.5">
          {[
            {
              id: 'all',
              label: `전체 (${
                (activeCheckup.metrics?.length || 0) + (activeCheckup.procedures?.length || 0)
              })`,
            },
            { id: 'abnormal', label: `주의·이상 (${abnormalCount})` },
            { id: 'procedures', label: `내시경·영상 (${activeCheckup.procedures?.length || 0})` },
          ].map((btn) => (
            <button
              key={btn.id}
              onClick={() => setFilterMode(btn.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                filterMode === btn.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* 내시경·초음파·영상 소견 섹션 */}
      {filteredProcedures.length > 0 && (
        <section className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-500 uppercase px-1">
            <Stethoscope className="w-3.5 h-3.5" /> 내시경 · 영상 소견 ({filteredProcedures.length})
          </h3>
          <div className="space-y-2">
            {filteredProcedures.map((proc) => (
              <div
                key={`${proc.code || proc.name}-${proc._origIdx}`}
                className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-medium shrink-0">
                      {proc.category || '영상'}
                    </span>
                    <span className="font-bold text-sm text-slate-900 truncate">{proc.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                        STATUS_STYLE[proc.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {proc.status || '확인'}
                    </span>
                    {isEditMode && (
                      <button
                        onClick={() => handleDeleteProcedure(proc._origIdx, proc.name)}
                        className="p-1 text-red-500 hover:bg-red-50 rounded-lg"
                        title="이 소견 삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{proc.finding}</p>
                {proc.recommendation && (
                  <p className="text-xs text-blue-700 font-medium">권고: {proc.recommendation}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 카테고리별 수치 항목 섹션 */}
      {Object.keys(groupedMetrics).length > 0 && (
        <div className="space-y-3">
          {Object.entries(groupedMetrics).map(([category, items]) => (
            <section
              key={category}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
            >
              <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex justify-between items-center">
                <h3 className="text-xs font-bold text-slate-700">{category}</h3>
                <span className="text-[11px] text-slate-400">{items.length}개 항목</span>
              </div>
              <div className="divide-y divide-slate-100">
                {items.map((m) => (
                  <div
                    key={`${m.code || m.name}-${m._origIdx}`}
                    className="px-4 py-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{m.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        참고치: {m.refText || '-'}
                        {m.rawName && m.rawName !== m.name && ` · 원문: ${m.rawName}`}
                      </div>
                    </div>
                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <span className="font-bold text-sm text-slate-900">
                          {String(m.displayValue ?? '-')}
                        </span>
                        {m.unit && (
                          <span className="text-[11px] text-slate-500 ml-0.5">{m.unit}</span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          STATUS_STYLE[m.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {m.status || '정상'}
                      </span>
                      {isEditMode && (
                        <button
                          onClick={() => handleDeleteMetric(m._origIdx, m.name)}
                          className="p-1 text-red-500 hover:bg-red-50 rounded-lg"
                          title="이 항목 삭제"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 검색 결과 없음 */}
      {filteredMetrics.length === 0 && filteredProcedures.length === 0 && (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-1">
          <AlertCircle className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-600">조건에 맞는 항목이 없습니다.</p>
          <p className="text-xs text-slate-400">검색어나 필터 조건을 변경해 보세요.</p>
        </div>
      )}
    </div>
  );
}