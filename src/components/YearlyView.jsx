import { useState, useMemo, createElement } from 'react';
import {
  Calendar,
  Search,
  AlertTriangle,
  CheckCircle2,
  Info,
  Printer,
  Edit3,
  Plus,
  Save,
  Trash2,
  X,
  HeartPulse,
  Droplets,
  ShieldAlert,
  Activity,
  Stethoscope,
} from 'lucide-react';
import { db } from '../db/database';
import MetricInfoModal from './MetricInfoModal';

const STATUS_OPTIONS = ['정상', '주의', '경계', '추적관찰', '이상', '질환의심'];
const CATEGORY_SUGGESTIONS = [
  '신체계측',
  '혈압',
  '혈당',
  '지질',
  '간기능',
  '신장',
  '혈액',
  '갑상선',
  '종양표지자',
  '요검사',
  '안과',
  '청력',
  '기타',
];

function isAbnormalStatus(status) {
  const s = String(status || '').trim();
  return s !== '' && s !== '정상';
}

function getStatusBadgeClass(status) {
  const s = String(status || '정상').trim();
  if (s === '정상') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s.includes('주의') || s.includes('경계') || s.includes('추적')) {
    return 'bg-amber-50 text-amber-700 border-amber-200';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

// [6번 개편] 대사·심혈관·장기 건강 4대 핵심 지표 추출기 (혈압 · 공복혈당 · LDL · 간기능 ALT)
function extractCoreMetrics(metrics = []) {
  const findFirst = (predicates) => {
    for (const pred of predicates) {
      const found = metrics.find(pred);
      if (found) return found;
    }
    return null;
  };

  // 1. 혈압 (수축기/이완기 분리형·통합형 모두 대응)
  const bpCombined = findFirst([
    (m) =>
      String(m.code || '').toUpperCase() === 'BP' ||
      (String(m.name || '').includes('혈압') &&
        !String(m.name || '').includes('수축') &&
        !String(m.name || '').includes('이완') &&
        !String(m.name || '').includes('최고') &&
        !String(m.name || '').includes('최저')),
  ]);
  const sbp = findFirst([
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'SBP' || c === 'BP_SYS' || n.includes('수축기') || n.includes('최고혈압');
    },
  ]);
  const dbp = findFirst([
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'DBP' || c === 'BP_DIA' || n.includes('이완기') || n.includes('최저혈압');
    },
  ]);

  let bpCard;
  if (sbp && dbp) {
    const bpStatus = isAbnormalStatus(sbp.status)
      ? sbp.status
      : isAbnormalStatus(dbp.status)
      ? dbp.status
      : '정상';
    bpCard = {
      key: 'BP',
      title: '혈압 (심혈관)',
      displayValue: `${sbp.displayValue}/${dbp.displayValue}`,
      unit: 'mmHg',
      status: bpStatus,
      refText: '정상 120/80 미만',
      sourceItem: {
        ...sbp,
        name: '혈압 (수축기/이완기)',
        displayValue: `${sbp.displayValue}/${dbp.displayValue}`,
        unit: 'mmHg',
        status: bpStatus,
      },
      icon: HeartPulse,
      accent: 'text-rose-600',
    };
  } else if (bpCombined || sbp) {
    const target = bpCombined || sbp;
    bpCard = {
      key: 'BP',
      title: '혈압 (심혈관)',
      displayValue: target.displayValue,
      unit: target.unit || 'mmHg',
      status: target.status || '정상',
      refText: target.refText || '정상 120/80 미만',
      sourceItem: target,
      icon: HeartPulse,
      accent: 'text-rose-600',
    };
  } else {
    bpCard = {
      key: 'BP',
      title: '혈압 (심혈관)',
      displayValue: '-',
      unit: 'mmHg',
      status: '미기록',
      refText: '정상 120/80 미만',
      sourceItem: null,
      icon: HeartPulse,
      accent: 'text-rose-600',
    };
  }

  // 2. 공복혈당 (없으면 당화혈색소 자동 대체)
  const fbs = findFirst([
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return (
        c === 'FBS' ||
        c === 'GLUCOSE' ||
        c === 'FASTING_GLUCOSE' ||
        n.includes('공복혈당') ||
        n.includes('식전혈당') ||
        n === '혈당'
      );
    },
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'HBA1C' || n.includes('당화혈색소');
    },
  ]);

  const glucoseCard = {
    key: 'GLUCOSE',
    title: fbs && String(fbs.name || '').includes('당화') ? '당화혈색소 (당뇨)' : '공복혈당 (당뇨)',
    displayValue: fbs ? fbs.displayValue : '-',
    unit: fbs ? fbs.unit || 'mg/dL' : 'mg/dL',
    status: fbs ? fbs.status || '정상' : '미기록',
    refText: fbs?.refText || '정상 100 미만',
    sourceItem: fbs,
    icon: Droplets,
    accent: 'text-amber-600',
  };

  // 3. LDL 콜레스테롤 (없으면 총콜레스테롤 자동 대체)
  const ldl = findFirst([
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'LDL' || c === 'LDL_C' || n.includes('ldl') || n.includes('저밀도');
    },
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'TOTAL_CHOLESTEROL' || c === 'TC' || n.includes('총콜레스테롤');
    },
  ]);

  const lipidCard = {
    key: 'LDL',
    title:
      ldl && String(ldl.name || '').includes('총')
        ? '총콜레스테롤 (혈관)'
        : 'LDL 콜레스테롤 (혈관)',
    displayValue: ldl ? ldl.displayValue : '-',
    unit: ldl ? ldl.unit || 'mg/dL' : 'mg/dL',
    status: ldl ? ldl.status || '정상' : '미기록',
    refText: ldl?.refText || '정상 130 미만',
    sourceItem: ldl,
    icon: ShieldAlert,
    accent: 'text-blue-600',
  };

  // 4. 간기능 ALT (없으면 AST 또는 신사구체여과율 eGFR 자동 대체)
  const liver = findFirst([
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'ALT' || c === 'GPT' || n.includes('alt') || n.includes('gpt');
    },
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'AST' || c === 'GOT' || n.includes('ast') || n.includes('got');
    },
    (m) => {
      const c = String(m.code || '').toUpperCase();
      const n = String(m.name || '').toLowerCase();
      return c === 'EGFR' || c === 'GFR' || n.includes('사구체');
    },
  ]);

  const organTitle = !liver
    ? '간기능 ALT (간 대사)'
    : String(liver.name || '').includes('사구체') || String(liver.code || '').includes('GFR')
    ? '신장 eGFR (신장기능)'
    : `${liver.name} (간 대사)`;

  const organCard = {
    key: 'ORGAN',
    title: organTitle,
    displayValue: liver ? liver.displayValue : '-',
    unit: liver ? liver.unit || 'U/L' : 'U/L',
    status: liver ? liver.status || '정상' : '미기록',
    refText: liver?.refText || '정상 40 이하',
    sourceItem: liver,
    icon: Activity,
    accent: 'text-emerald-600',
  };

  return [bpCard, glucoseCard, lipidCard, organCard];
}

export default function YearlyView({ checkups = [], activeProfile, onDataChanged }) {
  const [selectedId, setSelectedId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'abnormal' | 'normal'
  const [searchText, setSearchText] = useState('');
  const [infoModalItem, setInfoModalItem] = useState(null);

  // [10-4번] 수치 개별 수정 · 수동 추가 모달 상태
  const [editModal, setEditModal] = useState(null);
  // { isNew: boolean, index: number, form: { category, code, name, displayValue, unit, refText, status } }
  const [saveToast, setSaveToast] = useState('');

  const sortedCheckups = useMemo(() => {
    return [...checkups].sort((a, b) => {
      const yDiff = (b.meta?.year || 0) - (a.meta?.year || 0);
      if (yDiff !== 0) return yDiff;
      return String(b.meta?.date || '').localeCompare(String(a.meta?.date || ''));
    });
  }, [checkups]);

  const activeCheckup = useMemo(() => {
    if (sortedCheckups.length === 0) return null;
    if (selectedId) {
      const found = sortedCheckups.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return sortedCheckups[0];
  }, [sortedCheckups, selectedId]);

  const coreCards = useMemo(
    () => extractCoreMetrics(activeCheckup?.metrics || []),
    [activeCheckup]
  );

  // [10-1번] 진료실용 A4 1장 요약 데이터 (최근 3개년)
  const printRecentCheckups = useMemo(() => sortedCheckups.slice(0, 3), [sortedCheckups]);

  const printAbnormalRows = useMemo(() => {
    const codeMap = new Map();
    for (const c of printRecentCheckups) {
      for (const m of c.metrics || []) {
        if (isAbnormalStatus(m.status)) {
          const key = m.code || m.name;
          if (!codeMap.has(key)) {
            codeMap.set(key, {
              key,
              name: m.name,
              unit: m.unit || '',
              refText: m.refText || '-',
            });
          }
        }
      }
    }

    return Array.from(codeMap.values()).map((row) => ({
      ...row,
      values: printRecentCheckups.map((c) => {
        const found = (c.metrics || []).find((m) => (m.code || m.name) === row.key);
        return found ? { value: found.displayValue, status: found.status } : null;
      }),
    }));
  }, [printRecentCheckups]);

  if (!activeCheckup) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-2">
        <Calendar className="w-9 h-9 text-slate-300 mx-auto"/>
        <p className="text-sm font-bold text-slate-700">저장된 종합 건강검진 기록이 없습니다.</p>
        <p className="text-xs text-slate-500">
          하단 <strong>[PDF추가]</strong> 탭에서 검진 PDF를 분석하거나 백업 JSON을 불러와 주세요.
        </p>
      </div>
    );
  }

  const allMetrics = activeCheckup.metrics || [];
  const abnormalCount = allMetrics.filter((m) => isAbnormalStatus(m.status)).length;
  const normalCount = allMetrics.length - abnormalCount;

  const filteredMetrics = allMetrics
    .map((m, originalIndex) => ({ ...m, originalIndex }))
    .filter((m) => {
      if (statusFilter === 'abnormal' && !isAbnormalStatus(m.status)) return false;
      if (statusFilter === 'normal' && isAbnormalStatus(m.status)) return false;
      if (searchText.trim()) {
        const q = searchText.trim().toLowerCase();
        const hay = `${m.name || ''} ${m.rawName || ''} ${m.category || ''} ${m.code || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  // 카테고리별 그룹핑
  const groupedMetrics = filteredMetrics.reduce((acc, item) => {
    const cat = item.category || '기타';
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(item);
    return acc;
  }, {});

  const openAddMetricModal = () => {
    setEditModal({
      isNew: true,
      index: -1,
      form: {
        category: '혈액',
        code: '',
        name: '',
        displayValue: '',
        unit: '',
        refText: '',
        status: '정상',
      },
    });
  };

  const openEditMetricModal = (metric, originalIndex) => {
    setEditModal({
      isNew: false,
      index: originalIndex,
      form: {
        category: metric.category || '기타',
        code: metric.code || '',
        name: metric.name || '',
        displayValue: metric.displayValue ?? '',
        unit: metric.unit || '',
        refText: metric.refText || '',
        status: metric.status || '정상',
      },
    });
  };

  const handleSaveMetricEdit = async () => {
    if (!editModal) return;
    const { isNew, index, form } = editModal;
    const trimmedName = form.name.trim();
    const trimmedVal = String(form.displayValue ?? '').trim();

    if (!trimmedName || !trimmedVal) {
      window.alert('항목명과 결과값은 필수입니다.');
      return;
    }

    const cleanedNum = trimmedVal.replace(/,/g, '');
    const numericValue = /^-?\d+(\.\d+)?$/.test(cleanedNum) ? Number(cleanedNum) : null;

    const target = await db.checkups.get(activeCheckup.id);
    if (!target) return;

    const nextMetrics = [...(target.metrics || [])];
    const generatedCode =
      form.code.trim().toUpperCase() || `CUSTOM_${Date.now().toString(36).toUpperCase()}`;

    const updatedObj = {
      ...(isNew ? {} : nextMetrics[index] || {}),
      category: form.category.trim() || '기타',
      code: generatedCode,
      name: trimmedName,
      rawName: isNew ? trimmedName : nextMetrics[index]?.rawName || trimmedName,
      displayValue: trimmedVal,
      numericValue,
      unit: form.unit.trim(),
      refText: form.refText.trim(),
      status: form.status || '정상',
    };

    if (isNew) {
      nextMetrics.push(updatedObj);
    } else if (index >= 0 && index < nextMetrics.length) {
      nextMetrics[index] = updatedObj;
    }

    await db.checkups.update(activeCheckup.id, { metrics: nextMetrics });
    await onDataChanged?.();
    setEditModal(null);
    setSaveToast(isNew ? `'${trimmedName}' 항목이 추가되었습니다.` : `'${trimmedName}' 수치가 수정되었습니다.`);
    setTimeout(() => setSaveToast(''), 3000);
  };

  const handleDeleteMetric = async () => {
    if (!editModal || editModal.isNew) return;
    const targetName = editModal.form.name || '이 항목';
    if (!window.confirm(`'${targetName}' 수치를 이 연도 기록에서 삭제할까요?`)) return;

    const target = await db.checkups.get(activeCheckup.id);
    if (!target) return;

    const nextMetrics = (target.metrics || []).filter((_, idx) => idx !== editModal.index);
    await db.checkups.update(activeCheckup.id, { metrics: nextMetrics });
    await onDataChanged?.();
    setEditModal(null);
    setSaveToast(`'${targetName}' 항목이 삭제되었습니다.`);
    setTimeout(() => setSaveToast(''), 3000);
  };

  const handlePrintClinicSummary = () => {
    window.print();
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* ==================== 일반 화면용 UI (인쇄 시 숨김) ==================== */}
      <div className="space-y-4 print:hidden">
        {/* 1. 연도 선택 & 진료용 인쇄 / 수동 추가 액션 바 */}
        <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {activeCheckup.meta?.year}년 종합 건강검진 결과
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeCheckup.meta?.date || '-'} · {activeCheckup.meta?.hospital || '검진기관 미상'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={openAddMetricModal}
                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5"/> 수치 추가
              </button>
              <button
                type="button"
                onClick={handlePrintClinicSummary}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                title="병원 진료용 최근 3개년 핵심·이상 요약 A4 1장 인쇄 및 PDF 저장"
              >
                <Printer className="w-3.5 h-3.5"/> 진료용 1장 인쇄/PDF
              </button>
            </div>
          </div>

          {/* 연도 선택 칩 */}
          <div className="flex flex-wrap gap-1.5">
            {sortedCheckups.map((c) => {
              const isSelected = c.id === activeCheckup.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    isSelected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {c.meta?.year}년
                </button>
              );
            })}
          </div>

          {activeCheckup.meta?.summary && (
            <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-3 text-xs text-slate-700 leading-relaxed">
              <span className="font-extrabold text-blue-700 mr-1.5">종합 소견</span>
              {activeCheckup.meta.summary}
            </div>
          )}

          {saveToast && <p className="text-xs font-bold text-emerald-600">{saveToast}</p>}
        </section>

        {/* 2. [6번 개편] 핵심 건강 지표 4종 (혈압 · 공복혈당 · LDL · 간기능 ALT) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-extrabold text-slate-700">핵심 건강 지표 4종</h3>
            <span className="text-[11px] text-slate-400">카드 클릭 시 의학 설명 보기</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {coreCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={() =>
                    setInfoModalItem(
                      card.sourceItem || {
                        code: card.key,
                        name: card.title,
                        displayValue: card.displayValue,
                        unit: card.unit,
                        refText: card.refText,
                      }
                    )
                  }
                  className="text-left bg-white hover:border-blue-300 rounded-2xl p-3.5 border border-slate-200 shadow-xs transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-500 truncate">
                      {card.title}
                    </span>
                    {createElement(Icon, { className: `w-4 h-4 shrink-0 ${card.accent}` })}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-extrabold text-slate-900">
                      {card.displayValue}
                    </span>
                    <span className="text-[10px] text-slate-400">{card.unit}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        card.status === '미기록'
                          ? 'bg-slate-50 text-slate-400 border-slate-200'
                          : getStatusBadgeClass(card.status)
                      }`}
                    >
                      {card.status}
                    </span>
                    <span className="text-[10px] text-slate-400 truncate">{card.refText}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. 검사 항목 필터 · 검색 및 전체 수치 목록 (개별 수정 지원) */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-bold ${
                    statusFilter === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  전체 ({allMetrics.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('abnormal')}
                  className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 ${
                    statusFilter === 'abnormal'
                      ? 'bg-rose-600 text-white'
                      : 'bg-white text-rose-600 border border-rose-200'
                  }`}
                >
                  <AlertTriangle className="w-3 h-3"/> 주의·이상 ({abnormalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('normal')}
                  className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 ${
                    statusFilter === 'normal'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-emerald-700 border border-emerald-200'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3"/> 정상 ({normalCount})
                </button>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"/>
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="항목명·카테고리 검색..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {Object.keys(groupedMetrics).length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              조건에 해당하는 검사 항목이 없습니다.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {Object.entries(groupedMetrics).map(([category, items]) => (
                <div key={category}>
                  <div className="px-4 py-2 bg-slate-50 text-[11px] font-extrabold text-slate-600">
                    {category} ({items.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {items.map((m) => (
                      <div
                        key={`${m.code}_${m.originalIndex}`}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/70"
                      >
                        <button
                          type="button"
                          onClick={() => setInfoModalItem(m)}
                          className="text-left min-w-0 flex-1 group"
                        >
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-bold text-slate-900 group-hover:text-blue-600 truncate">
                              {m.name}
                            </span>
                            <Info className="w-3 h-3 text-slate-300 group-hover:text-blue-500 shrink-0"/>
                          </div>
                          {m.refText && (
                            <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                              참고치: {m.refText}
                            </div>
                          )}
                        </button>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <span className="text-xs font-extrabold text-slate-900">
                              {m.displayValue}
                            </span>
                            {m.unit && (
                              <span className="text-[10px] text-slate-400 ml-0.5">{m.unit}</span>
                            )}
                          </div>

                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadgeClass(
                              m.status
                            )}`}
                          >
                            {m.status || '정상'}
                          </span>

                          <button
                            type="button"
                            onClick={() => openEditMetricModal(m, m.originalIndex)}
                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="수치 수정·삭제"
                          >
                            <Edit3 className="w-3.5 h-3.5"/>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. 내시경 · 초음파 · 영상 검사 소견 */}
        {(activeCheckup.procedures?.length || 0) > 0 && (
          <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Stethoscope className="w-4 h-4 text-blue-600"/> 내시경 · 영상 검사 소견 (
              {activeCheckup.procedures.length}건)
            </h3>
            <div className="space-y-2">
              {activeCheckup.procedures.map((p, idx) => (
                <div
                  key={`${p.code}_${idx}`}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900">{p.name}</span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadgeClass(
                          p.status
                        )}`}
                      >
                        {p.status || '정상'}
                      </span>
                      {p.nextDueYear && (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                          권장 차기: {p.nextDueYear}년
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{p.finding}</p>
                  {p.recommendation && (
                    <p className="text-[11px] font-semibold text-blue-700">
                      권고: {p.recommendation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* ==================== [10-1번] 진료실용 A4 1장 요약 인쇄 전용 레이아웃 ==================== */}
      <div className="hidden print:block bg-white text-slate-900 p-2 space-y-4 text-xs">
        <div className="border-b-2 border-slate-900 pb-2 flex items-end justify-between">
          <div>
            <h1 className="text-lg font-extrabold">건강검진 진료 참고용 요약표</h1>
            <p className="text-[11px] text-slate-600 mt-0.5">
              대상자: <strong>{activeProfile?.name || '본인'}</strong>
              {activeProfile?.birthYear ? ` (${activeProfile.birthYear}년생` : ''}
              {activeProfile?.birthYear
                ? `, ${activeProfile.gender === 'female' ? '여성' : '남성'})`
                : ` (${activeProfile?.gender === 'female' ? '여성' : '남성'})`}
            </p>
          </div>
          <div className="text-right text-[10px] text-slate-500">
            <div>출력일: {todayStr}</div>
            <div>최근 {printRecentCheckups.length}개년 종합 요약</div>
          </div>
        </div>

        {/* 1. 최근 검진 핵심 4대 지표 */}
        <div>
          <h2 className="text-xs font-extrabold bg-slate-100 px-2 py-1 mb-2">
            1. 최근 검진 핵심 4대 지표 ({activeCheckup.meta?.year}년 · {activeCheckup.meta?.hospital})
          </h2>
          <div className="grid grid-cols-4 gap-2">
            {coreCards.map((c) => (
              <div key={c.key} className="border border-slate-300 rounded p-2">
                <div className="text-[10px] text-slate-500">{c.title}</div>
                <div className="text-sm font-extrabold mt-0.5">
                  {c.displayValue} <span className="text-[10px] font-normal">{c.unit}</span>
                </div>
                <div className="text-[10px] font-bold mt-0.5">{c.status}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 2. 최근 3개년 주의·이상 지표 추이 표 */}
        <div>
          <h2 className="text-xs font-extrabold bg-slate-100 px-2 py-1 mb-2">
            2. 최근 {printRecentCheckups.length}개년 주의·이상 항목 비교
          </h2>
          {printAbnormalRows.length === 0 ? (
            <p className="text-[11px] text-slate-600 px-1">
              최근 검진에서 별도의 주의·이상 수치 항목이 없습니다.
            </p>
          ) : (
            <table className="w-full border-collapse border border-slate-300 text-[11px]">
              <thead>
                <tr className="bg-slate-50">
                  <th className="border border-slate-300 px-2 py-1 text-left">항목명</th>
                  <th className="border border-slate-300 px-2 py-1 text-left">참고치</th>
                  {printRecentCheckups.map((c) => (
                    <th key={c.id} className="border border-slate-300 px-2 py-1 text-right">
                      {c.meta?.year}년
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {printAbnormalRows.map((row) => (
                  <tr key={row.key}>
                    <td className="border border-slate-300 px-2 py-1 font-bold">
                      {row.name} {row.unit && <span className="font-normal">({row.unit})</span>}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-slate-600">{row.refText}</td>
                    {row.values.map((cell, idx) => (
                      <td key={idx} className="border border-slate-300 px-2 py-1 text-right">
                        {cell ? (
                          <span className={isAbnormalStatus(cell.status) ? 'font-extrabold' : ''}>
                            {cell.value} ({cell.status})
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* 3. 최신 내시경·영상 검사 소견 및 종합 소견 */}
        <div>
          <h2 className="text-xs font-extrabold bg-slate-100 px-2 py-1 mb-2">
            3. 주요 내시경·영상 소견 및 종합 판정 ({activeCheckup.meta?.year}년)
          </h2>
          {activeCheckup.meta?.summary && (
            <p className="text-[11px] mb-2 leading-relaxed border border-slate-200 p-2 rounded">
              <strong>종합 소견:</strong> {activeCheckup.meta.summary}
            </p>
          )}
          {(activeCheckup.procedures?.length || 0) > 0 ? (
            <table className="w-full border-collapse border border-slate-300 text-[11px]">
              <thead>
                <tr className="bg-slate-50">
                  <th className="border border-slate-300 px-2 py-1 text-left w-36">검사명</th>
                  <th className="border border-slate-300 px-2 py-1 text-left">소견 및 권고</th>
                  <th className="border border-slate-300 px-2 py-1 text-center w-16">판정</th>
                </tr>
              </thead>
              <tbody>
                {activeCheckup.procedures.map((p, idx) => (
                  <tr key={idx}>
                    <td className="border border-slate-300 px-2 py-1 font-bold">{p.name}</td>
                    <td className="border border-slate-300 px-2 py-1">
                      {p.finding}
                      {p.recommendation ? ` / 권고: ${p.recommendation}` : ''}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-center font-bold">
                      {p.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-[11px] text-slate-500">기록된 내시경·영상 소견이 없습니다.</p>
          )}
        </div>
      </div>

      {/* ==================== [10-4번] 검진 수치 개별 수정 · 수동 추가 모달 ==================== */}
      {editModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center p-3 print:hidden"
          onClick={() => setEditModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                {editModal.isNew
                  ? `${activeCheckup.meta?.year}년 검진 수치 수동 추가`
                  : `${activeCheckup.meta?.year}년 수치 개별 수정`}
              </h3>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4"/>
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">카테고리</label>
                  <select
                    value={editModal.form.category}
                    onChange={(e) =>
                      setEditModal((prev) => ({
                        ...prev,
                        form: { ...prev.form, category: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  >
                    {CATEGORY_SUGGESTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">판정 상태</label>
                  <select
                    value={editModal.form.status}
                    onChange={(e) =>
                      setEditModal((prev) => ({
                        ...prev,
                        form: { ...prev.form, status: e.target.value },
                      }))
                    }
                    className="w-full px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">항목명 *</label>
                <input
                  type="text"
                  value={editModal.form.name}
                  onChange={(e) =>
                    setEditModal((prev) => ({
                      ...prev,
                      form: { ...prev.form, name: e.target.value },
                    }))
                  }
                  placeholder="예: 공복혈당, LDL 콜레스테롤"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">결과값 *</label>
                  <input
                    type="text"
                    value={editModal.form.displayValue}
                    onChange={(e) =>
                      setEditModal((prev) => ({
                        ...prev,
                        form: { ...prev.form, displayValue: e.target.value },
                      }))
                    }
                    placeholder="예: 95, 120/78, 음성"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 block">단위</label>
                  <input
                    type="text"
                    value={editModal.form.unit}
                    onChange={(e) =>
                      setEditModal((prev) => ({
                        ...prev,
                        form: { ...prev.form, unit: e.target.value },
                      }))
                    }
                    placeholder="예: mg/dL, U/L, %"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700 block">정상 참고치</label>
                <input
                  type="text"
                  value={editModal.form.refText}
                  onChange={(e) =>
                    setEditModal((prev) => ({
                      ...prev,
                      form: { ...prev.form, refText: e.target.value },
                    }))
                  }
                  placeholder="예: 70~99, 130 미만"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 flex gap-2">
              {!editModal.isNew && (
                <button
                  type="button"
                  onClick={handleDeleteMetric}
                  className="px-3 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5"/> 삭제
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveMetricEdit}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4"/> 저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 항목 의학 설명 팝업 */}
      {createElement(MetricInfoModal, { item: infoModalItem, onClose: () => setInfoModalItem(null) })}
    </div>
  );
}