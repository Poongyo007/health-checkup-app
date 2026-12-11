import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Activity,
  Scale,
  TrendingUp,
  TrendingDown,
  Minus,
  Edit3,
  Save,
  X,
  Info,
  LineChart,
  Sparkles,
  AlertCircle,
  Ruler,
  Flame,
} from 'lucide-react';
import { db } from '../db/database';
import MetricInfoModal from './MetricInfoModal';

function extractNumeric(m) {
  if (!m) return null;
  if (typeof m.numericValue === 'number' && Number.isFinite(m.numericValue)) {
    return m.numericValue;
  }
  const cleaned = String(m.displayValue || '').replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return cleaned ? Number(cleaned[0]) : null;
}

const BODY_SPECS = [
  {
    code: 'HEIGHT',
    name: '신장',
    unit: 'cm',
    placeholder: '177.9',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return code === 'HEIGHT' || name === '신장' || name === '키';
    },
    match: (m) => {
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return name.includes('신장') || name.includes('height');
    },
  },
  {
    code: 'WEIGHT',
    name: '체중',
    unit: 'kg',
    placeholder: '80.8',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return code === 'WEIGHT' || name === '체중' || name === '몸무게';
    },
    match: (m) => {
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      if (
        name.includes('표준') ||
        name.includes('적정') ||
        name.includes('권장') ||
        name.includes('조절') ||
        name.includes('제지방')
      ) {
        return false;
      }
      return name.includes('체중') || name === 'weight';
    },
  },
  {
    code: 'SKELETAL_MUSCLE',
    name: '골격근량',
    unit: 'kg',
    placeholder: '36.0',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || '').trim().toLowerCase();
      const rawName = String(m.rawName || '').trim().toLowerCase();
      if (code === 'SOFT_LEAN_MASS') return false;
      if (!rawName.includes('골격') && rawName.includes('근육량')) return false;
      if (name.includes('조절') || name.includes('제지방') || name.includes('부위')) return false;
      return (
        code === 'SKELETAL_MUSCLE' ||
        code === 'SMM' ||
        name.includes('골격근') ||
        rawName.includes('골격근') ||
        name.includes('skeletal')
      );
    },
    match: () => false,
  },
  {
    code: 'BODY_FAT_MASS',
    name: '체지방량',
    unit: 'kg',
    placeholder: '16.4',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return code === 'BODY_FAT_MASS' || code === 'BFM' || name.includes('체지방량');
    },
    match: (m) => {
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      const unit = String(m.unit || '').trim().toLowerCase();
      if (
        name.includes('률') ||
        name.includes('율') ||
        unit === '%' ||
        name.includes('내장') ||
        name.includes('피하') ||
        name.includes('조절')
      ) {
        return false;
      }
      return name.includes('체지방');
    },
  },
  {
    code: 'BODY_FAT_PERCENT',
    name: '체지방률',
    unit: '%',
    placeholder: '20.3',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return (
        code === 'BODY_FAT_PERCENT' ||
        code === 'PBF' ||
        name.includes('체지방률') ||
        name.includes('체지방율') ||
        name.includes('지방률')
      );
    },
    match: (m) => {
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      const unit = String(m.unit || '').trim().toLowerCase();
      return name.includes('체지방') && unit === '%';
    },
  },
  {
    code: 'BMI',
    name: '체질량지수(BMI)',
    unit: 'kg/m²',
    placeholder: '25.5',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return code === 'BMI' || name.includes('체질량') || name.includes('bmi');
    },
    match: () => false,
  },
  {
    code: 'WAIST',
    name: '허리둘레',
    unit: 'cm',
    placeholder: '87.8',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      // 복부지방률(WHR, 0.7~1.2) 오매칭 원천 차단
      if (code === 'WHR' || name.includes('지방률') || name.includes('ratio')) return false;
      const waistNum = extractNumeric(m);
      if (waistNum !== null && waistNum < 30) return false;
      return (
        code === 'WAIST' ||
        name.includes('허리둘레') ||
        name.includes('복부둘레') ||
        name.includes('waist')
      );
    },
    match: () => false,
  },
  {
    code: 'VISCERAL_FAT',
    name: '내장지방레벨',
    unit: '레벨',
    placeholder: '9',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return (
        code === 'VISCERAL_FAT' ||
        code === 'VISCERAL_FAT_LEVEL' ||
        name.includes('내장지방레벨') ||
        name.includes('내장지방 레벨') ||
        name.includes('내장지방지수')
      );
    },
    match: (m) => {
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      if (name.includes('면적') || name.includes('량') || name.includes('비율')) return false;
      return name.includes('내장지방') || name.includes('visceral');
    },
  },
  {
    code: 'BMR',
    name: '기초대사량',
    unit: 'kcal',
    placeholder: '1760',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      return code === 'BMR' || name.includes('기초대사') || name.includes('bmr');
    },
    match: () => false,
  },
];

function findMetricBySpec(metrics, spec) {
  if (!Array.isArray(metrics) || metrics.length === 0) return null;
  if (typeof spec.priorityMatch === 'function') {
    const exact = metrics.find((m) => spec.priorityMatch(m));
    if (exact) return exact;
  }
  return metrics.find((m) => spec.match(m)) || null;
}

const CHART_METRICS = [
  { code: 'WEIGHT', label: '체중(kg)', color: '#2563eb' },
  { code: 'SKELETAL_MUSCLE', label: '골격근량(kg)', color: '#059669' },
  { code: 'BODY_FAT_MASS', label: '체지방량(kg)', color: '#e11d48' },
  { code: 'BODY_FAT_PERCENT', label: '체지방률(%)', color: '#d97706' },
  { code: 'BMI', label: 'BMI', color: '#7c3aed' },
  { code: 'WAIST', label: '허리둘레(cm)', color: '#0891b2' },
  { code: 'BMR', label: '기초대사량(kcal)', color: '#ea580c' },
  { code: 'HEIGHT', label: '신장(cm)', color: '#475569' },
];

function InBodyGaugeBar({
  label,
  value,
  unit,
  minScale,
  stdMin,
  stdMax,
  maxScale,
  isHigherBetter,
  onInfo,
}) {
  const hasVal = typeof value === 'number' && Number.isFinite(value);
  const clampPct = (v) =>
    Math.max(0, Math.min(100, ((v - minScale) / (maxScale - minScale)) * 100));

  const valPct = hasVal ? clampPct(value) : 0;
  const stdStartPct = clampPct(stdMin);
  const stdEndPct = clampPct(stdMax);

  let statusText = '미기록';
  let statusColor = 'text-slate-400 bg-slate-100';
  let barColor = 'bg-slate-300';

  if (hasVal) {
    if (value < stdMin) {
      statusText = '표준 이하';
      statusColor = isHigherBetter ? 'text-amber-700 bg-amber-50' : 'text-sky-700 bg-sky-50';
      barColor = isHigherBetter ? 'bg-amber-400' : 'bg-sky-500';
    } else if (value > stdMax) {
      statusText = '표준 이상';
      statusColor = isHigherBetter ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50';
      barColor = isHigherBetter ? 'bg-emerald-500' : 'bg-rose-500';
    } else {
      statusText = '표준';
      statusColor = 'text-emerald-700 bg-emerald-50';
      barColor = 'bg-blue-600';
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={onInfo}
          className="flex items-center gap-1 font-bold text-slate-800 hover:text-blue-600"
        >
          <span>{label}</span>
          <Info className="w-3.5 h-3.5 text-slate-400" />
        </button>
        <div className="flex items-center gap-2">
          <span className="font-extrabold text-slate-900">
            {hasVal ? `${value} ${unit}` : '-'}
          </span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${statusColor}`}>
            {statusText}
          </span>
        </div>
      </div>

      <div className="relative h-3.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          style={{
            left: `${stdStartPct}%`,
            width: `${Math.max(4, stdEndPct - stdStartPct)}%`,
          }}
          className="absolute top-0 bottom-0 bg-emerald-200/60 border-x border-emerald-400/70"
        />
        {hasVal && (
          <div
            style={{ width: `${Math.max(3, valPct)}%` }}
            className={`relative h-full rounded-full transition-all duration-300 ${barColor}`}
          />
        )}
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>표준 이하</span>
        <span className="font-semibold text-emerald-700">
          표준 ({Number(stdMin.toFixed(1))} ~ {Number(stdMax.toFixed(1))} {unit})
        </span>
        <span>표준 이상</span>
      </div>
    </div>
  );
}

export default function BodyCompositionView({ checkups = [], activeProfile, onDataChanged }) {
  const savedProfileRow = useLiveQuery(() => db.settings.get('userProfile'), []);
  const gender = activeProfile?.gender || savedProfileRow?.value?.gender || 'male';

  const [selectedCheckupId, setSelectedCheckupId] = useState(null);
  const [chartCode, setChartCode] = useState('WEIGHT');
  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [saveNotice, setSaveNotice] = useState('');
  const [infoModalItem, setInfoModalItem] = useState(null);

  const timeline = useMemo(() => {
    if (!checkups || checkups.length === 0) return [];
    const sorted = [...checkups].sort((a, b) => {
      const dateA = String(a.meta?.date || `${a.meta?.year || 0}-01-01`);
      const dateB = String(b.meta?.date || `${b.meta?.year || 0}-01-01`);
      const cmp = dateA.localeCompare(dateB);
      if (cmp !== 0) return cmp;
      return (a.meta?.year || 0) - (b.meta?.year || 0);
    });

    const inbodyYmCount = {};
    for (const c of sorted) {
      if (c.recordType === 'inbody') {
        const ym = String(c.meta?.date || `${c.meta?.year}-01`).slice(0, 7);
        inbodyYmCount[ym] = (inbodyYmCount[ym] || 0) + 1;
      }
    }

    return sorted.map((c) => {
      const isInbody = c.recordType === 'inbody';
      const dateStr = String(c.meta?.date || `${c.meta?.year}-01-01`);
      const ym = dateStr.slice(0, 7);

      let periodLabel;
      if (isInbody) {
        periodLabel =
          inbodyYmCount[ym] > 1 ? dateStr.replace(/-/g, '.') : ym.replace('-', '.');
      } else {
        periodLabel = `${c.meta?.year}년`;
      }

      const values = {};
      const rawItems = {};
      for (const spec of BODY_SPECS) {
        const found = findMetricBySpec(c.metrics, spec);
        values[spec.code] = extractNumeric(found);
        rawItems[spec.code] = found || null;
      }

      if (values.BMI === null && values.HEIGHT && values.WEIGHT) {
        const hm = values.HEIGHT / 100;
        if (hm > 0) values.BMI = Number((values.WEIGHT / (hm * hm)).toFixed(1));
      }
      if (values.BODY_FAT_PERCENT === null && values.WEIGHT && values.BODY_FAT_MASS) {
        values.BODY_FAT_PERCENT = Number(((values.BODY_FAT_MASS / values.WEIGHT) * 100).toFixed(1));
      }
      if (values.BODY_FAT_MASS === null && values.WEIGHT && values.BODY_FAT_PERCENT) {
        values.BODY_FAT_MASS = Number(((values.WEIGHT * values.BODY_FAT_PERCENT) / 100).toFixed(1));
      }

      return {
        checkup: c,
        id: c.id,
        isInbody,
        periodLabel,
        year: c.meta?.year,
        date: dateStr,
        hospital: c.meta?.hospital || (isInbody ? '인바디 측정' : '검진기관 미상'),
        values,
        rawItems,
      };
    });
  }, [checkups]);

  const activeEntry = useMemo(() => {
    if (timeline.length === 0) return null;
    if (selectedCheckupId) {
      const found = timeline.find((t) => t.id === selectedCheckupId);
      if (found) return found;
    }
    return timeline[timeline.length - 1];
  }, [timeline, selectedCheckupId]);

  const prevEntry = useMemo(() => {
    if (!activeEntry || timeline.length < 2) return null;
    const idx = timeline.findIndex((t) => t.id === activeEntry.id);
    return idx > 0 ? timeline[idx - 1] : null;
  }, [timeline, activeEntry]);

  if (timeline.length === 0 || !activeEntry) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-2">
        <Scale className="w-9 h-9 text-slate-300 mx-auto" />
        <p className="text-sm font-bold text-slate-700">저장된 체성분·신체계측 기록이 없습니다.</p>
        <p className="text-xs text-slate-500">
          하단 <strong>[PDF추가]</strong>에서 종합검진 또는 인바디 전용 PDF·사진을 분석하면 자동 표시됩니다.
        </p>
      </div>
    );
  }

  const latestHeight =
    activeEntry.values.HEIGHT ||
    [...timeline].reverse().find((t) => t.values.HEIGHT)?.values.HEIGHT ||
    (gender === 'female' ? 162 : 174);
  const heightM = latestHeight / 100;
  const stdWeight = Number((heightM * heightM * (gender === 'female' ? 21 : 22)).toFixed(1));
  const stdMuscle = Number((stdWeight * (gender === 'female' ? 0.36 : 0.45)).toFixed(1));
  const stdFat = Number((stdWeight * (gender === 'female' ? 0.23 : 0.15)).toFixed(1));

  const wVal = activeEntry.values.WEIGHT;
  const mVal = activeEntry.values.SKELETAL_MUSCLE;
  const fVal = activeEntry.values.BODY_FAT_MASS;
  let bodyShape = null;

  if (wVal !== null && mVal !== null && fVal !== null) {
    const wPct = (wVal / stdWeight) * 100;
    const mPct = (mVal / stdMuscle) * 100;
    const fPct = (fVal / stdFat) * 100;
    if (mPct >= wPct + 3 && mPct >= fPct) {
      bodyShape = {
        type: 'D형 (강인·근육 발달형)',
        desc: '체중·체지방 대비 골격근량이 우수하게 발달한 이상적인 운동 체형입니다.',
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      };
    } else if (mPct < wPct - 3 && fPct > wPct + 5) {
      bodyShape = {
        type: 'C형 (체지방 우세·근력 보강형)',
        desc: '골격근량에 비해 체지방 비중이 높습니다. 근력 운동과 체지방 감량을 병행하면 좋습니다.',
        tone: 'bg-amber-50 border-amber-200 text-amber-800',
      };
    } else {
      bodyShape = {
        type: 'I형 (표준 균형형)',
        desc: '체중·골격근량·체지방량이 전반적으로 고른 균형을 이루고 있습니다.',
        tone: 'bg-blue-50 border-blue-200 text-blue-800',
      };
    }
  }

  const openEditModal = () => {
    const initial = {};
    for (const spec of BODY_SPECS) {
      const val = activeEntry.values[spec.code];
      initial[spec.code] = val !== null && val !== undefined ? String(val) : '';
    }
    setEditForm(initial);
    setShowEditModal(true);
  };

  const handleSaveManualBody = async () => {
    const target = await db.checkups.get(activeEntry.id);
    if (!target) return;

    const nextMetrics = [...(target.metrics || [])];

    for (const spec of BODY_SPECS) {
      const rawStr = String(editForm[spec.code] ?? '').trim();
      const num = rawStr === '' ? null : Number(rawStr);
      if (rawStr !== '' && !Number.isFinite(num)) continue;

      const existingItem = findMetricBySpec(nextMetrics, spec);
      const existingIdx = existingItem ? nextMetrics.indexOf(existingItem) : -1;

      if (num !== null) {
        const entryObj = {
          category: '신체계측',
          code: spec.code,
          name: spec.name,
          rawName: spec.name,
          displayValue: String(num),
          numericValue: num,
          unit: spec.unit,
          refText: existingIdx >= 0 ? nextMetrics[existingIdx].refText || '' : '',
          refMin: existingIdx >= 0 ? nextMetrics[existingIdx].refMin ?? null : null,
          refMax: existingIdx >= 0 ? nextMetrics[existingIdx].refMax ?? null : null,
          status: existingIdx >= 0 ? nextMetrics[existingIdx].status || '정상' : '정상',
        };
        if (existingIdx >= 0) {
          nextMetrics[existingIdx] = { ...nextMetrics[existingIdx], ...entryObj };
        } else {
          nextMetrics.push(entryObj);
        }
      }
    }

    await db.checkups.update(activeEntry.id, { metrics: nextMetrics });
    await onDataChanged?.();
    setShowEditModal(false);
    setSaveNotice(`${activeEntry.periodLabel} 체성분 데이터가 저장되었습니다.`);
    setTimeout(() => setSaveNotice(''), 3000);
  };

  const activeChartMeta = CHART_METRICS.find((c) => c.code === chartCode) || CHART_METRICS[0];
  const chartPoints = timeline
    .map((t) => ({
      id: t.id,
      label: t.periodLabel,
      val: t.values[chartCode],
    }))
    .filter((p) => p.val !== null && Number.isFinite(p.val));

  const svgW = 480;
  const svgH = 200;
  const padL = 44;
  const padR = 24;
  const padT = 26;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  let yMin = 0;
  let yMax = 100;
  if (chartPoints.length > 0) {
    const vals = chartPoints.map((p) => p.val);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const range = maxV - minV;
    const margin = range === 0 ? Math.max(Math.abs(maxV) * 0.15, 3) : range * 0.25;
    yMin = minV - margin;
    yMax = maxV + margin;
  }

  const getX = (idx) =>
    chartPoints.length <= 1 ? padL + plotW / 2 : padL + (idx / (chartPoints.length - 1)) * plotW;
  const getY = (v) =>
    yMax === yMin ? padT + plotH / 2 : padT + ((yMax - v) / (yMax - yMin)) * plotH;

  const polylineStr = chartPoints
    .map((p, idx) => `${getX(idx).toFixed(1)},${getY(p.val).toFixed(1)}`)
    .join(' ');

  const heroSpecs = ['WEIGHT', 'SKELETAL_MUSCLE', 'BODY_FAT_PERCENT', 'BMI'];
  const missingInbody =
    activeEntry.values.SKELETAL_MUSCLE === null &&
    activeEntry.values.BODY_FAT_MASS === null &&
    activeEntry.values.BODY_FAT_PERCENT === null;

  const pbfStdMin = gender === 'female' ? 18 : 10;
  const pbfStdMax = gender === 'female' ? 28 : 20;
  const waistStdMin = gender === 'female' ? 62 : 70;
  const waistStdMax = gender === 'female' ? 84.9 : 89.9;

  return (
    <div className="space-y-4">
      {/* 1. 상단 기간 선택 & 월별 전환 / 수치 입력 버튼 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-extrabold text-slate-900">
              <Activity className="w-5 h-5 text-blue-600" /> 체성분 · 인바디 분석
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              기준: <strong>{activeEntry.periodLabel}</strong> ({activeEntry.hospital}) ·{' '}
              {gender === 'female' ? '여성' : '남성'} 표준 적용
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            
            <button
              type="button"
              onClick={openEditModal}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" /> {activeEntry.periodLabel} 수치 입력·수정
            </button>
          </div>
        </div>

        {/* 신장 · 기초대사량 즉시 확인 배지 */}
        <div className="flex flex-wrap gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold">
            <Ruler className="w-3.5 h-3.5 text-slate-500" />
            신장: <span>{activeEntry.values.HEIGHT ?? latestHeight} cm</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-50 text-orange-800 font-bold">
            <Flame className="w-3.5 h-3.5 text-orange-500" />
            기초대사량:{' '}
            <span>{activeEntry.values.BMR !== null ? `${activeEntry.values.BMR} kcal` : '-'}</span>
          </div>
        </div>

        {/* 기간 선택 칩 */}
        <div className="flex flex-wrap gap-1.5">
          {[...timeline].reverse().map((t) => {
            const isSelected = t.id === activeEntry.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedCheckupId(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1 ${
                  isSelected
                    ? t.isInbody
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-900 text-white border-slate-900'
                    : t.isInbody
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{t.periodLabel}</span>
                {t.isInbody && (
                  <span
                    className={`text-[9px] px-1 rounded ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    인바디
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {saveNotice && <p className="text-xs text-emerald-600 font-bold">{saveNotice}</p>}

        {missingInbody && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              {activeEntry.periodLabel} 기록에 골격근량·체지방 데이터가 없습니다.{' '}
              <strong>[PDF추가]에서 인바디 PDF·사진을 추가</strong>하거나 우측 상단{' '}
              <strong>[수치 입력·수정]</strong>으로 바로 보완할 수 있습니다.
            </span>
          </div>
        )}
      </section>

      {/* 2. 핵심 4대 체성분 카드 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {heroSpecs.map((code) => {
          const spec = BODY_SPECS.find((s) => s.code === code);
          const val = activeEntry.values[code];
          const prevVal = prevEntry?.values[code] ?? null;
          const delta =
            val !== null && prevVal !== null ? Number((val - prevVal).toFixed(1)) : null;

          return (
            <button
              key={code}
              type="button"
              onClick={() =>
                setInfoModalItem(
                  activeEntry.rawItems[code] || {
                    code: spec.code,
                    name: spec.name,
                    category: '신체계측',
                    displayValue: val !== null ? String(val) : '-',
                    unit: spec.unit,
                  }
                )
              }
              className="text-left bg-white hover:border-blue-300 rounded-2xl p-3.5 border border-slate-200 shadow-xs transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                <span>{spec.name}</span>
                <Info className="w-3.5 h-3.5 text-slate-300" />
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-xl font-extrabold text-slate-900">
                  {val !== null ? val : '-'}
                </span>
                <span className="text-[11px] text-slate-400">{spec.unit}</span>
              </div>
              <div className="text-[11px] font-bold flex items-center gap-0.5 min-h-[16px]">
                {delta !== null ? (
                  <span
                    className={`inline-flex items-center gap-0.5 ${
                      delta > 0
                        ? code === 'SKELETAL_MUSCLE'
                          ? 'text-emerald-600'
                          : 'text-rose-600'
                        : delta < 0
                        ? code === 'SKELETAL_MUSCLE'
                          ? 'text-amber-600'
                          : 'text-sky-600'
                        : 'text-slate-400'
                    }`}
                  >
                    {delta > 0 ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : delta < 0 ? (
                      <TrendingDown className="w-3 h-3" />
                    ) : (
                      <Minus className="w-3 h-3" />
                    )}
                    {prevEntry.periodLabel} 대비 {delta > 0 ? `+${delta}` : delta}
                  </span>
                ) : (
                  <span className="text-slate-400 font-normal">비교 기록 없음</span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. 인바디 스타일 표준 구간 막대 그래프 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Scale className="w-4 h-4 text-blue-600" /> 인바디(InBody) 표준 구간 분석 (
            {activeEntry.periodLabel})
          </h3>
          <span className="text-[11px] text-slate-400">신장 {latestHeight}cm 기준</span>
        </div>

        {bodyShape && (
          <div className={`border rounded-xl p-3 space-y-0.5 ${bodyShape.tone}`}>
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <Sparkles className="w-4 h-4" /> 체형 패턴: {bodyShape.type}
            </div>
            <p className="text-[11px] opacity-90">{bodyShape.desc}</p>
          </div>
        )}

        <div className="space-y-4">
          <InBodyGaugeBar
            label="체중"
            value={activeEntry.values.WEIGHT}
            unit="kg"
            minScale={stdWeight * 0.55}
            stdMin={stdWeight * 0.85}
            stdMax={stdWeight * 1.15}
            maxScale={stdWeight * 1.6}
            isHigherBetter={false}
            onInfo={() =>
              setInfoModalItem({
                code: 'WEIGHT',
                name: '체중',
                category: '신체계측',
                displayValue: activeEntry.values.WEIGHT ?? '-',
                unit: 'kg',
              })
            }
          />
          <InBodyGaugeBar
            label="골격근량"
            value={activeEntry.values.SKELETAL_MUSCLE}
            unit="kg"
            minScale={stdMuscle * 0.65}
            stdMin={stdMuscle * 0.9}
            stdMax={stdMuscle * 1.1}
            maxScale={stdMuscle * 1.45}
            isHigherBetter={true}
            onInfo={() =>
              setInfoModalItem({
                code: 'SKELETAL_MUSCLE',
                name: '골격근량',
                category: '신체계측',
                displayValue: activeEntry.values.SKELETAL_MUSCLE ?? '-',
                unit: 'kg',
              })
            }
          />
          <InBodyGaugeBar
            label="체지방량"
            value={activeEntry.values.BODY_FAT_MASS}
            unit="kg"
            minScale={stdFat * 0.3}
            stdMin={stdFat * 0.8}
            stdMax={stdFat * 1.6}
            maxScale={stdFat * 2.6}
            isHigherBetter={false}
            onInfo={() =>
              setInfoModalItem({
                code: 'BODY_FAT_MASS',
                name: '체지방량',
                category: '신체계측',
                displayValue: activeEntry.values.BODY_FAT_MASS ?? '-',
                unit: 'kg',
              })
            }
          />
          <div className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <InBodyGaugeBar
              label="체질량지수 (BMI)"
              value={activeEntry.values.BMI}
              unit="kg/m²"
              minScale={14}
              stdMin={18.5}
              stdMax={22.9}
              maxScale={34}
              isHigherBetter={false}
              onInfo={() =>
                setInfoModalItem({
                  code: 'BMI',
                  name: '체질량지수(BMI)',
                  category: '신체계측',
                  displayValue: activeEntry.values.BMI ?? '-',
                  unit: 'kg/m²',
                })
              }
            />
            <InBodyGaugeBar
              label="체지방률"
              value={activeEntry.values.BODY_FAT_PERCENT}
              unit="%"
              minScale={5}
              stdMin={pbfStdMin}
              stdMax={pbfStdMax}
              maxScale={42}
              isHigherBetter={false}
              onInfo={() =>
                setInfoModalItem({
                  code: 'BODY_FAT_PERCENT',
                  name: '체지방률',
                  category: '신체계측',
                  displayValue: activeEntry.values.BODY_FAT_PERCENT ?? '-',
                  unit: '%',
                })
              }
            />
            <InBodyGaugeBar
              label="허리둘레"
              value={activeEntry.values.WAIST}
              unit="cm"
              minScale={55}
              stdMin={waistStdMin}
              stdMax={waistStdMax}
              maxScale={115}
              isHigherBetter={false}
              onInfo={() =>
                setInfoModalItem({
                  code: 'WAIST',
                  name: '허리둘레',
                  category: '신체계측',
                  displayValue: activeEntry.values.WAIST ?? '-',
                  unit: 'cm',
                })
              }
            />
            <InBodyGaugeBar
              label="내장지방 레벨"
              value={activeEntry.values.VISCERAL_FAT}
              unit="레벨"
              minScale={1}
              stdMin={1}
              stdMax={9}
              maxScale={20}
              isHigherBetter={false}
              onInfo={() =>
                setInfoModalItem({
                  code: 'VISCERAL_FAT',
                  name: '내장지방레벨',
                  category: '신체계측',
                  displayValue: activeEntry.values.VISCERAL_FAT ?? '-',
                  unit: '레벨',
                })
              }
            />
          </div>
        </div>
      </section>

      {/* 4. 기간별(연·월) 체성분 변화 추이 그래프 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <LineChart className="w-4 h-4 text-blue-600" /> 체성분 변화 추이 (연·월 통합)
          </h3>
          <div className="flex flex-wrap gap-1">
            {CHART_METRICS.map((cm) => (
              <button
                key={cm.code}
                type="button"
                onClick={() => setChartCode(cm.code)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  chartCode === cm.code
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cm.label}
              </button>
            ))}
          </div>
        </div>

        {chartPoints.length > 0 ? (
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="w-full h-auto overflow-visible select-none"
          >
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
                  <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8">
                    {Number(val.toFixed(1))}
                  </text>
                </g>
              );
            })}

            {chartPoints.length >= 2 && (
              <polyline
                fill="none"
                stroke={activeChartMeta.color}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylineStr}
              />
            )}

            {chartPoints.map((pt, idx) => {
              const cx = getX(idx);
              const cy = getY(pt.val);
              return (
                <g key={pt.id}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="5.5"
                    fill="#ffffff"
                    stroke={activeChartMeta.color}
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
                    {pt.val}
                  </text>
                  <text
                    x={cx}
                    y={svgH - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill="#64748b"
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        ) : (
          <div className="bg-slate-50 rounded-xl p-5 text-center text-xs text-slate-400">
            선택한 <strong>{activeChartMeta.label}</strong> 기록이 아직 없습니다.
          </div>
        )}
      </section>

      {/* 5. 체성분 변화량 한눈에 보기 표 */}
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-slate-800">
            체성분 변화량 한눈에 보기 (총 {timeline.length}건)
          </h3>
          <span className="text-[10px] text-slate-400">항목명 클릭 시 설명</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="sticky left-0 z-10 bg-slate-50 text-left px-3 py-2.5 min-w-[110px] border-r border-slate-200">
                  체성분 항목
                </th>
                {timeline.map((t, idx) => (
                  <th
                    key={t.id}
                    className={`text-right px-2.5 py-2.5 min-w-[64px] whitespace-nowrap ${
                      idx === timeline.length - 1
                        ? 'text-blue-700 bg-blue-50/40'
                        : t.isInbody
                        ? 'text-emerald-700 bg-emerald-50/30'
                        : ''
                    }`}
                  >
                    {t.periodLabel}
                  </th>
                ))}
                <th className="text-right px-3 py-2.5 min-w-[74px] whitespace-nowrap border-l border-slate-200">
                  전체 변화
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {BODY_SPECS.map((spec) => {
                const nums = timeline
                  .map((t) => ({ label: t.periodLabel, val: t.values[spec.code] }))
                  .filter((p) => p.val !== null);
                const spanDelta =
                  nums.length >= 2
                    ? Number((nums[nums.length - 1].val - nums[0].val).toFixed(1))
                    : null;

                return (
                  <tr key={spec.code} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setInfoModalItem({
                            code: spec.code,
                            name: spec.name,
                            category: '신체계측',
                            displayValue:
                              activeEntry.values[spec.code] !== null
                                ? String(activeEntry.values[spec.code])
                                : '-',
                            unit: spec.unit,
                          })
                        }
                        className="text-left group"
                      >
                        <div className="font-bold text-slate-900 group-hover:text-blue-600">
                          {spec.name}
                        </div>
                        <div className="text-[10px] text-slate-400">{spec.unit}</div>
                      </button>
                    </td>

                    {timeline.map((t, idx) => {
                      const val = t.values[spec.code];
                      const isLatest = idx === timeline.length - 1;
                      return (
                        <td
                          key={t.id}
                          className={`text-right px-2.5 py-2.5 whitespace-nowrap ${
                            val === null
                              ? 'text-slate-300'
                              : isLatest
                              ? 'font-extrabold text-slate-900 bg-blue-50/20'
                              : 'text-slate-700'
                          }`}
                        >
                          {val !== null ? val : '-'}
                        </td>
                      );
                    })}

                    <td className="text-right px-3 py-2.5 whitespace-nowrap border-l border-slate-100">
                      {spanDelta !== null ? (
                        <span
                          className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full font-bold text-[11px] ${
                            spanDelta > 0
                              ? spec.code === 'SKELETAL_MUSCLE' || spec.code === 'BMR'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-600'
                              : spanDelta < 0
                              ? spec.code === 'SKELETAL_MUSCLE' || spec.code === 'BMR'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-sky-50 text-sky-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {spanDelta > 0 ? `+${spanDelta}` : spanDelta}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 인바디 수치 직접 입력·수정 모달 */}
      {showEditModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center p-3"
          onClick={() => setShowEditModal(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {activeEntry.periodLabel} 체성분 · 인바디 수치 입력
                </h3>
                <p className="text-[11px] text-slate-500">
                  비어 있는 항목만 입력하거나 기존 수치를 보완할 수 있습니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-3 text-xs">
              {BODY_SPECS.map((spec) => (
                <div key={spec.code} className="space-y-1">
                  <label className="font-bold text-slate-700 block">
                    {spec.name}{' '}
                    <span className="text-[10px] font-normal text-slate-400">({spec.unit})</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={editForm[spec.code] ?? ''}
                    onChange={(e) =>
                      setEditForm((prev) => ({ ...prev, [spec.code]: e.target.value }))
                    }
                    placeholder={spec.placeholder}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:outline-none focus:border-blue-500"
                  />
                </div>
              ))}
            </div>

            <div className="p-3 border-t border-slate-200 bg-white flex gap-2">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleSaveManualBody}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4" /> 로컬 DB에 저장
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 항목 상세 설명 팝업 */}
      <MetricInfoModal item={infoModalItem} onClose={() => setInfoModalItem(null)} />
    </div>
  );
}