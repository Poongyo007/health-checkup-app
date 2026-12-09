import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Calendar,
  Activity,
  GitCompare,
  FilePlus,
  Database,
  Trash2,
  X,
  CheckSquare,
  Square,
} from 'lucide-react';
import { db, seedSampleData, clearAllData } from './db/database';
import ScheduleAlerts from './components/ScheduleAlerts';
import YearlyView from './components/YearlyView';
import BodyCompositionView from './components/BodyCompositionView';
import CompareView from './components/CompareView';
import PdfUploader from './components/PdfUploader';

const TABS = [
  { id: 'home', label: '홈·알림', icon: Bell },
  { id: 'yearly', label: '연도별', icon: Calendar },
  { id: 'body', label: '체성분', icon: Activity },
  { id: 'compare', label: '연도비교', icon: GitCompare },
  { id: 'upload', label: 'PDF추가', icon: FilePlus },
];

// 1. 높아도 좋은 지표 (상한 초과 시 '정상' 처리)
const HIGHER_IS_BETTER_RULES = [
  {
    match: (code, name, raw) =>
      code === 'SOFT_LEAN_MASS' ||
      (!name.includes('지방') &&
        !raw.includes('지방') &&
        !name.includes('조절') &&
        (name.includes('근육량') || raw.includes('근육량'))),
    fallbackMin: 35,
  },
  {
    match: (code, name, raw) =>
      code === 'SKELETAL_MUSCLE' ||
      code === 'SMM' ||
      (!name.includes('조절') &&
        !name.includes('부위') &&
        (name.includes('골격근') || raw.includes('골격근'))),
    fallbackMin: 20,
  },
  {
    match: (code, name, raw) =>
      code === 'FFM' || name.includes('제지방') || raw.includes('제지방'),
    fallbackMin: 35,
  },
  {
    match: (code, name, raw) =>
      code === 'BMR' || name.includes('기초대사') || raw.includes('기초대사'),
    fallbackMin: 1100,
  },
  {
    match: (code, name, raw) =>
      code === 'HDL' || name.includes('hdl') || raw.includes('hdl') || name.includes('고밀도'),
    fallbackMin: 40,
  },
  {
    match: (code, name, raw) =>
      code === 'EGFR' || code === 'GFR' || name.includes('사구체') || name.includes('gfr'),
    fallbackMin: 60,
  },
  {
    match: (code, name, raw) =>
      code.includes('FVC') ||
      code.includes('FEV') ||
      name.includes('폐활량') ||
      name.includes('노력성') ||
      raw.includes('fev') ||
      raw.includes('fvc'),
    fallbackMin: 80,
  },
  {
    match: (code, name, raw) =>
      code.includes('VITAMIN_D') ||
      code.includes('VIT_D') ||
      name.includes('비타민d') ||
      name.includes('비타민 d') ||
      raw.includes('vitamin d'),
    fallbackMin: 20,
  },
  {
    match: (code, name, raw) =>
      code === 'HBSAB' ||
      code === 'HAVAB' ||
      name.includes('간염항체') ||
      name.includes('간염 항체') ||
      raw.includes('anti-hbs') ||
      raw.includes('anti-hav'),
    fallbackMin: 10,
  },
];

// 2. 낮아도 좋은 지표 (상한 이하이면서 안전 최소치 이상이면 '정상' 처리)
const LOWER_IS_BETTER_RULES = [
  {
    // 간·담도 효소 (AST, ALT, γ-GTP, ALP)
    match: (code, name, raw) =>
      ['AST', 'GOT', 'ALT', 'GPT', 'GGT', 'GTP', 'ALP'].includes(code) ||
      name.includes('ast') ||
      name.includes('alt') ||
      name.includes('감마') ||
      name.includes('gtp') ||
      name.includes('알칼리') ||
      raw.includes('ast') ||
      raw.includes('alt'),
    safeFloor: 0,
    fallbackMax: 45,
  },
  {
    // 빌리루빈
    match: (code, name, raw) =>
      code.includes('BILIRUBIN') || name.includes('빌리루빈') || raw.includes('bilirubin'),
    safeFloor: 0,
    fallbackMax: 1.3,
  },
  {
    // LDL 콜레스테롤
    match: (code, name, raw) =>
      code === 'LDL' || name.includes('ldl') || raw.includes('ldl') || name.includes('저밀도'),
    safeFloor: 40,
    fallbackMax: 130,
  },
  {
    // 중성지방 (TG)
    match: (code, name, raw) =>
      code === 'TG' ||
      code === 'TRIGLYCERIDE' ||
      name.includes('중성지방') ||
      raw.includes('triglyceride'),
    safeFloor: 30,
    fallbackMax: 150,
  },
  {
    // 염증수치 (CRP, hs-CRP)
    match: (code, name, raw) =>
      code.includes('CRP') || name.includes('crp') || name.includes('반응성단백') || name.includes('반응성 단백'),
    safeFloor: 0,
    fallbackMax: 0.5,
  },
  {
    // 요산, BUN
    match: (code, name, raw) =>
      code === 'URIC_ACID' || code === 'BUN' || name.includes('요산') || name.includes('요소질소'),
    safeFloor: 2.5,
    fallbackMax: 7.0,
  },
  {
    // 종양표지자
    match: (code, name, raw) =>
      ['AFP', 'CEA', 'CA19_9', 'CA19-9', 'CA125', 'PSA'].includes(code) ||
      name.includes('종양표지') ||
      name.includes('태아단백') ||
      name.includes('전립선특이'),
    safeFloor: 0,
    fallbackMax: 5.0,
  },
  {
    // 체지방량 · 체지방률 · 내장지방레벨 (극단적 저체지방 제외)
    match: (code, name, raw) =>
      ['BODY_FAT_MASS', 'BODY_FAT_PERCENT', 'VISCERAL_FAT'].includes(code) ||
      name.includes('체지방') ||
      name.includes('내장지방'),
    safeFloor: 1,
    fallbackMax: 25,
  },
];

function extractNum(m) {
  if (!m) return null;
  if (typeof m.numericValue === 'number' && Number.isFinite(m.numericValue)) {
    return m.numericValue;
  }
  const match = String(m.displayValue || '')
    .replace(/,/g, '')
    .match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function parseRefBounds(m) {
  let refMin = typeof m.refMin === 'number' && Number.isFinite(m.refMin) ? m.refMin : null;
  let refMax = typeof m.refMax === 'number' && Number.isFinite(m.refMax) ? m.refMax : null;

  if ((refMin === null || refMax === null) && m.refText) {
    const str = String(m.refText).replace(/,/g, '');
    const rangeMatch = str.match(/(\d+(?:\.\d+)?)\s*[~-]\s*(\d+(?:\.\d+)?)/);
    if (rangeMatch) {
      if (refMin === null) refMin = Number(rangeMatch[1]);
      if (refMax === null) refMax = Number(rangeMatch[2]);
    } else {
      const underMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:미만|이하|<|≤)/);
      if (underMatch && refMax === null) refMax = Number(underMatch[1]);
      const overMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:이상|초과|>|≥)/);
      if (overMatch && refMin === null) refMin = Number(overMatch[1]);
    }
  }
  return { refMin, refMax };
}

function sanitizeCheckupMetrics(checkup) {
  const metrics = Array.isArray(checkup?.metrics) ? checkup.metrics : [];
  if (metrics.length === 0) return metrics;

  // 같은 연도의 체성분 보조 지표 조회 (근육형 BMI 판단용)
  const findVal = (pred) => {
    const item = metrics.find(pred);
    return extractNum(item);
  };

  const weightVal = findVal(
    (m) => m.code === 'WEIGHT' || m.name === '체중' || m.rawName === '체중'
  );
  const smmVal = findVal(
    (m) => m.code === 'SKELETAL_MUSCLE' || m.code === 'SMM' || String(m.name || '').includes('골격근')
  );
  const pbfVal = findVal(
    (m) => m.code === 'BODY_FAT_PERCENT' || m.code === 'PBF' || String(m.name || '').includes('체지방률')
  );
  const waistVal = findVal(
    (m) => m.code === 'WAIST' || String(m.name || '').includes('허리둘레') || String(m.name || '').includes('복부둘레')
  );
  const visceralVal = findVal(
    (m) => m.code === 'VISCERAL_FAT' || String(m.name || '').includes('내장지방레벨')
  );

  // 근육형 체형 여부 (골격근량이 체중의 40% 이상이고 복부비만·내장비만이 없을 때)
  const hasStrongMuscle =
    smmVal !== null && (weightVal !== null ? smmVal >= weightVal * 0.4 : smmVal >= 32);
  const isFatHealthy = pbfVal === null || pbfVal <= 22.0;
  const isWaistHealthy = waistVal === null || waistVal < 90.0;
  const isVisceralHealthy = visceralVal === null || visceralVal < 10;
  const isMuscularBuild = hasStrongMuscle && isFatHealthy && isWaistHealthy && isVisceralHealthy;

  return metrics.map((m) => {
    if (!m || !m.status || m.status === '정상') return m;

    const code = String(m.code || '').toUpperCase();
    const name = String(m.name || '').toLowerCase();
    const raw = String(m.rawName || '').toLowerCase();
    const num = extractNum(m);
    if (num === null) return m;

    const { refMin, refMax } = parseRefBounds(m);

    // 1. 근육형 과체중 BMI 보정 (BMI 18.5 ~ 27.0 이면서 근육 발달 + 복부/체지방 양호)
    if (code === 'BMI' || name.includes('체질량') || name.includes('bmi')) {
      if (num >= 18.5 && num <= 27.0 && isMuscularBuild) {
        return { ...m, status: '정상' };
      }
      return m;
    }

    // 2. 높아도 좋은 지표 보정
    const highRule = HIGHER_IS_BETTER_RULES.find((r) => r.match(code, name, raw));
    if (highRule) {
      const minBound = refMin !== null ? refMin : highRule.fallbackMin;
      if (num >= minBound) {
        return { ...m, status: '정상' };
      }
      return m;
    }

    // 3. 낮아도 좋은 지표 보정
    const lowRule = LOWER_IS_BETTER_RULES.find((r) => r.match(code, name, raw));
    if (lowRule) {
      const maxBound = refMax !== null ? refMax : lowRule.fallbackMax;
      if (num >= lowRule.safeFloor && num <= maxBound) {
        return { ...m, status: '정상' };
      }
      return m;
    }

    return m;
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const checkups =
    useLiveQuery(async () => {
      const list = await db.checkups.toArray();
      return list
        .sort((a, b) => (b.meta?.year || 0) - (a.meta?.year || 0))
        .map((c) => ({
          ...c,
          metrics: sanitizeCheckupMetrics(c),
        }));
    }, []) || [];

  const openDeleteModal = () => {
    setSelectedIds([]);
    setShowDeleteModal(true);
  };

  const toggleSelectId = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === checkups.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(checkups.map((c) => c.id));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (window.confirm(`선택한 ${selectedIds.length}개 연도의 검진 기록을 삭제할까요?`)) {
      await db.checkups.bulkDelete(selectedIds);
      setSelectedIds([]);
      if (selectedIds.length >= checkups.length) {
        setShowDeleteModal(false);
      }
    }
  };

  const handleDeleteOne = async (item) => {
    const label = `${item.meta?.year || ''}년 (${item.meta?.hospital || '검진기관 미상'})`;
    if (window.confirm(`${label} 기록을 삭제할까요?`)) {
      await db.checkups.delete(item.id);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    }
  };

  const handleClearAll = async () => {
    if (window.confirm('저장된 모든 연도의 검진 기록을 일괄 삭제할까요?')) {
      await clearAllData();
      setSelectedIds([]);
      setShowDeleteModal(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-slate-50 flex flex-col relative">
      {/* 상단 앱 바 */}
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">내 건강검진 수첩</h1>
            <p className="text-xs text-slate-500">
              저장된 검진: <strong className="text-blue-600">{checkups.length}개년</strong>
            </p>
          </div>
          <div className="flex gap-1.5">
            <button
              onClick={seedSampleData}
              className="flex items-center gap-1 text-xs bg-blue-50 text-blue-700 px-2.5 py-1.5 rounded-lg font-medium hover:bg-blue-100"
            >
              <Database className="w-3.5 h-3.5" /> 샘플넣기
            </button>
            {checkups.length > 0 && (
              <button
                onClick={openDeleteModal}
                className="flex items-center gap-1 text-xs bg-slate-100 text-slate-700 px-2.5 py-1.5 rounded-lg font-medium hover:bg-red-50 hover:text-red-600"
                title="연도별 선택·부분 삭제"
              >
                <Trash2 className="w-3.5 h-3.5" /> 삭제
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 메인 콘텐츠 영역 */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 sm:px-6 pb-24">
        {activeTab === 'home' && (
          <ScheduleAlerts checkups={checkups} onNavigate={setActiveTab} />
        )}
        {activeTab === 'yearly' && <YearlyView checkups={checkups} />}
        {activeTab === 'body' && <BodyCompositionView checkups={checkups} />}
        {activeTab === 'compare' && <CompareView checkups={checkups} />}
        {activeTab === 'upload' && (
          <PdfUploader checkups={checkups} onSaved={() => setActiveTab('yearly')} />
        )}
      </main>

      {/* 연도별 선택·부분 삭제 모달 */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">저장된 검진 기록 삭제</h2>
                <p className="text-[11px] text-slate-500">
                  지울 연도를 개별 삭제하거나 체크해 선택 삭제하세요.
                </p>
              </div>
              <button
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {checkups.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                삭제할 검진 기록이 없습니다.
              </div>
            ) : (
              <>
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <button
                    onClick={toggleSelectAll}
                    className="flex items-center gap-1.5 font-semibold text-slate-700"
                  >
                    {selectedIds.length === checkups.length ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    전체 선택 ({selectedIds.length}/{checkups.length})
                  </button>
                  <button
                    onClick={handleClearAll}
                    className="text-red-600 font-semibold hover:underline"
                  >
                    전체 초기화
                  </button>
                </div>

                <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
                  {checkups.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`px-4 py-3 flex items-center justify-between gap-2 ${
                          checked ? 'bg-red-50/50' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSelectId(item.id)}
                          className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-red-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900">
                              {item.meta?.year}년{' '}
                              <span className="text-xs font-normal text-slate-500">
                                ({item.meta?.date || '-'})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              {item.meta?.hospital || '검진기관 미상'} · 수치{' '}
                              {item.metrics?.length || 0}개 · 영상 {item.procedures?.length || 0}건
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOne(item)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg shrink-0"
                        >
                          삭제
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="p-3 border-t border-slate-200 bg-white flex gap-2">
                  <button
                    onClick={() => setShowDeleteModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
                  >
                    닫기
                  </button>
                  <button
                    onClick={handleDeleteSelected}
                    disabled={selectedIds.length === 0}
                    className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl text-xs font-bold"
                  >
                    선택한 {selectedIds.length}개 연도 삭제
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 하단 반응형 내비게이션 바 */}
      <nav className="fixed bottom-0 left-0 right-0 w-full bg-white border-t border-slate-200 px-2 py-2 z-20">
        <div className="max-w-5xl mx-auto flex justify-around">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center gap-1 px-3 py-1 rounded-lg transition-colors ${
                  isActive ? 'text-blue-600 font-semibold' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px]">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}