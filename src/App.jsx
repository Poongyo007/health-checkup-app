import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Calendar,
  Activity,
  GitCompare,
  FilePlus,
  Trash2,
  X,
  CheckSquare,
  Square,
  Users,
  UserPlus,
  Check,
  Edit3,
} from 'lucide-react';
import { db, clearAllData } from './db/database';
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

const DEFAULT_PROFILE = {
  id: 'default',
  name: '본인',
  birthYear: '',
  gender: 'male',
};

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
    match: (code, name, raw) =>
      code.includes('BILIRUBIN') || name.includes('빌리루빈') || raw.includes('bilirubin'),
    safeFloor: 0,
    fallbackMax: 1.3,
  },
  {
    match: (code, name, raw) =>
      code === 'LDL' || name.includes('ldl') || raw.includes('ldl') || name.includes('저밀도'),
    safeFloor: 40,
    fallbackMax: 130,
  },
  {
    match: (code, name, raw) =>
      code === 'TG' ||
      code === 'TRIGLYCERIDE' ||
      name.includes('중성지방') ||
      raw.includes('triglyceride'),
    safeFloor: 30,
    fallbackMax: 150,
  },
  {
    match: (code, name, raw) =>
      code.includes('CRP') ||
      name.includes('crp') ||
      name.includes('반응성단백') ||
      name.includes('반응성 단백'),
    safeFloor: 0,
    fallbackMax: 0.5,
  },
  {
    match: (code, name, raw) =>
      code === 'URIC_ACID' || code === 'BUN' || name.includes('요산') || name.includes('요소질소'),
    safeFloor: 2.5,
    fallbackMax: 7.0,
  },
  {
    match: (code, name, raw) =>
      ['AFP', 'CEA', 'CA19_9', 'CA19-9', 'CA125', 'PSA'].includes(code) ||
      name.includes('종양표지') ||
      name.includes('태아단백') ||
      name.includes('전립선특이'),
    safeFloor: 0,
    fallbackMax: 5.0,
  },
  {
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
    (m) =>
      m.code === 'WAIST' ||
      String(m.name || '').includes('허리둘레') ||
      String(m.name || '').includes('복부둘레')
  );
  const visceralVal = findVal(
    (m) => m.code === 'VISCERAL_FAT' || String(m.name || '').includes('내장지방레벨')
  );

  const hasStrongMuscle =
    smmVal !== null && (weightVal !== null ? smmVal >= weightVal * 0.4 : smmVal >= 32);
  const isFatHealthy = pbfVal === null || pbfVal <= 22.0;
  const isWaistHealthy = waistVal === null || waistVal < 90.0;
  const isVisceralHealthy = visceralVal === null || visceralVal < 10;
  const isMuscularBuild = hasStrongMuscle && isFatHealthy && isWaistHealthy && isVisceralHealthy;

  return metrics.map((m) => {
    if (!m) return m;
    const preCode = String(m.code || '').toUpperCase();
    const preName = String(m.name || '').toLowerCase();
    const preNum = extractNum(m);
    if (
      (preCode === 'WAIST' || preName.includes('허리둘레') || preName.includes('복부둘레')) &&
      preNum !== null &&
      preNum > 0 &&
      preNum < 30
    ) {
      return { ...m, code: 'WHR', name: '복부지방률(WHR)', unit: '' };
    }
    if (!m.status || m.status === '정상') return m;

    const code = String(m.code || '').toUpperCase();
    const name = String(m.name || '').toLowerCase();
    const raw = String(m.rawName || '').toLowerCase();
    const num = extractNum(m);
    if (num === null) return m;

    const { refMin, refMax } = parseRefBounds(m);

    if (code === 'BMI' || name.includes('체질량') || name.includes('bmi')) {
      if (num >= 18.5 && num <= 27.0 && isMuscularBuild) {
        return { ...m, status: '정상' };
      }
      return m;
    }

    const highRule = HIGHER_IS_BETTER_RULES.find((r) => r.match(code, name, raw));
    if (highRule) {
      const minBound = refMin !== null ? refMin : highRule.fallbackMin;
      if (num >= minBound) {
        return { ...m, status: '정상' };
      }
      return m;
    }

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

  // 가족 프로필 관리 모달 상태
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileForm, setProfileForm] = useState({
    editingId: null,
    name: '',
    birthYear: '',
    gender: 'male',
  });

  // 전체 검진·체성분 기록 조회
  const allCheckups =
    useLiveQuery(async () => {
      const list = await db.checkups.toArray();
      return list
        .sort((a, b) => {
          const yDiff = (b.meta?.year || 0) - (a.meta?.year || 0);
          if (yDiff !== 0) return yDiff;
          return String(b.meta?.date || '').localeCompare(String(a.meta?.date || ''));
        })
        .map((c) => ({
          ...c,
          metrics: sanitizeCheckupMetrics(c),
        }));
    }, []) || [];

  // 설정값(프로필 목록 · 활성 프로필 · 백업 상태) 실시간 조회
  const settingsMap =
    useLiveQuery(async () => {
      const rows = await db.settings.toArray();
      const map = {};
      for (const r of rows) {
        map[r.key] = r.value;
      }
      return map;
    }, []) || {};

  // 가족 프로필 목록 구성 (기존 단일 userProfile 자동 호환)
  const profiles = useMemo(() => {
    const savedList = settingsMap.profiles;
    if (Array.isArray(savedList) && savedList.length > 0) {
      return savedList;
    }
    const legacy = settingsMap.userProfile || {};
    return [
      {
        ...DEFAULT_PROFILE,
        birthYear: legacy.birthYear || '',
        gender: legacy.gender || 'male',
      },
    ];
  }, [settingsMap]);

  const activeProfileId = useMemo(() => {
    const savedId = settingsMap.activeProfileId;
    if (savedId && profiles.some((p) => p.id === savedId)) {
      return savedId;
    }
    return profiles[0]?.id || 'default';
  }, [settingsMap.activeProfileId, profiles]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0] || DEFAULT_PROFILE,
    [profiles, activeProfileId]
  );

  // 프로필별 기록 필터링 (기존 profileId 없는 기록은 'default' 본인 프로필 귀속)
  const profileAllRecords = useMemo(() => {
    return allCheckups.filter((c) => {
      const pid = c.profileId || 'default';
      return pid === activeProfile.id;
    });
  }, [allCheckups, activeProfile.id]);

  // 종합 건강검진 기록 (인바디 전용 기록 제외 -> 홈·연도별·연도비교 전용)
  const regularCheckups = useMemo(() => {
    return profileAllRecords.filter((c) => c.recordType !== 'inbody');
  }, [profileAllRecords]);

  // 미백업 상태 계산 (데이터 변경 시점 > 마지막 백업 시점)
  const needsBackup = useMemo(() => {
    if (allCheckups.length === 0) return false;
    const lastMod = Number(settingsMap.lastModifiedAt || 0);
    const lastBak = Number(settingsMap.lastBackupAt || 0);
    if (lastBak === 0) return true;
    return lastMod > lastBak;
  }, [allCheckups.length, settingsMap.lastModifiedAt, settingsMap.lastBackupAt]);

  // 기존 ScheduleAlerts / BodyCompositionView와 userProfile 설정 동기화 유지
  useEffect(() => {
    const legacy = settingsMap.userProfile;
    if (
      activeProfile &&
      (String(legacy?.birthYear || '') !== String(activeProfile.birthYear || '') ||
        (legacy?.gender || 'male') !== (activeProfile.gender || 'male'))
    ) {
      db.settings
        .put({
          key: 'userProfile',
          value: {
            birthYear: activeProfile.birthYear ? Number(activeProfile.birthYear) : '',
            gender: activeProfile.gender || 'male',
          },
        })
        .catch(() => {});
    }
  }, [activeProfile, settingsMap.userProfile]);

  const markDataModified = async () => {
    await db.settings.put({ key: 'lastModifiedAt', value: Date.now() });
  };

  const markBackupDone = async () => {
    await db.settings.put({ key: 'lastBackupAt', value: Date.now() });
  };

  // 가족 프로필 전환
  const handleSelectProfile = async (profile) => {
    await db.settings.put({ key: 'activeProfileId', value: profile.id });
    await db.settings.put({
      key: 'userProfile',
      value: {
        birthYear: profile.birthYear ? Number(profile.birthYear) : '',
        gender: profile.gender || 'male',
      },
    });
    setShowProfileModal(false);
  };

  // 가족 프로필 추가 / 수정 저장
  const handleSaveProfile = async () => {
    const trimmedName = profileForm.name.trim();
    if (!trimmedName) {
      window.alert('프로필 이름(예: 본인, 배우자, 아버지)을 입력해 주세요.');
      return;
    }

    const birthNum = profileForm.birthYear ? Number(profileForm.birthYear) : '';
    let nextProfiles;
    let nextActiveId = activeProfile.id;

    if (profileForm.editingId) {
      nextProfiles = profiles.map((p) =>
        p.id === profileForm.editingId
          ? { ...p, name: trimmedName, birthYear: birthNum, gender: profileForm.gender }
          : p
      );
      nextActiveId = profileForm.editingId;
    } else {
      const newProfile = {
        id: `profile_${Date.now().toString(36)}`,
        name: trimmedName,
        birthYear: birthNum,
        gender: profileForm.gender,
      };
      nextProfiles = [...profiles, newProfile];
      nextActiveId = newProfile.id;
    }

    await db.settings.put({ key: 'profiles', value: nextProfiles });
    await db.settings.put({ key: 'activeProfileId', value: nextActiveId });
    const target = nextProfiles.find((p) => p.id === nextActiveId);
    if (target) {
      await db.settings.put({
        key: 'userProfile',
        value: { birthYear: target.birthYear || '', gender: target.gender || 'male' },
      });
    }
    await markDataModified();
    setProfileForm({ editingId: null, name: '', birthYear: '', gender: 'male' });
  };

  // 가족 프로필 삭제 (본인 default 제외)
  const handleDeleteProfile = async (profile) => {
    if (profile.id === 'default') return;
    if (
      !window.confirm(
        `'${profile.name}' 프로필과 해당 프로필의 검진 기록을 모두 삭제할까요?`
      )
    ) {
      return;
    }

    const targetIds = allCheckups
      .filter((c) => (c.profileId || 'default') === profile.id)
      .map((c) => c.id);
    if (targetIds.length > 0) {
      await db.checkups.bulkDelete(targetIds);
    }

    const nextProfiles = profiles.filter((p) => p.id !== profile.id);
    await db.settings.put({ key: 'profiles', value: nextProfiles });
    if (activeProfile.id === profile.id) {
      await db.settings.put({ key: 'activeProfileId', value: nextProfiles[0]?.id || 'default' });
    }
    await markDataModified();
  };

  // 기록 삭제 모달 제어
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
    if (selectedIds.length === profileAllRecords.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(profileAllRecords.map((c) => c.id));
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (window.confirm(`선택한 ${selectedIds.length}건의 기록을 삭제할까요?`)) {
      await db.checkups.bulkDelete(selectedIds);
      await markDataModified();
      setSelectedIds([]);
      if (selectedIds.length >= profileAllRecords.length) {
        setShowDeleteModal(false);
      }
    }
  };

  const handleDeleteOne = async (item) => {
    const tag = item.recordType === 'inbody' ? '[인바디]' : '[검진]';
    const label = `${tag} ${item.meta?.date || item.meta?.year} (${item.meta?.hospital || '기관 미상'})`;
    if (window.confirm(`${label} 기록을 삭제할까요?`)) {
      await db.checkups.delete(item.id);
      await markDataModified();
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    }
  };

  const handleClearProfileRecords = async () => {
    const scopeLabel =
      profiles.length > 1 ? `'${activeProfile.name}' 프로필의 모든 기록` : '저장된 모든 기록';
    if (window.confirm(`${scopeLabel}을 일괄 삭제할까요?`)) {
      if (profiles.length > 1) {
        const ids = profileAllRecords.map((c) => c.id);
        if (ids.length > 0) await db.checkups.bulkDelete(ids);
      } else {
        await clearAllData();
      }
      await markDataModified();
      setSelectedIds([]);
      setShowDeleteModal(false);
    }
  };

  const inbodyOnlyCount = profileAllRecords.length - regularCheckups.length;

  return (
    <div className="w-full min-h-screen bg-slate-50 flex flex-col relative">
      {/* 상단 앱 바 (샘플넣기 제거 · 가족 프로필 전환 버튼 추가) */}
      <header className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 print:hidden">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 truncate">내 건강검진 수첩</h1>
            <p className="text-xs text-slate-500">
              검진 <strong className="text-blue-600">{regularCheckups.length}개년</strong>
              {inbodyOnlyCount > 0 && (
                <span>
                  {' '}
                  · 인바디 <strong className="text-emerald-600">{inbodyOnlyCount}건</strong>
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfileForm({ editingId: null, name: '', birthYear: '', gender: 'male' });
                setShowProfileModal(true);
              }}
              className="flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-100 px-2.5 py-1.5 rounded-lg font-bold hover:bg-blue-100"
              title="가족 프로필 전환 및 관리"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="max-w-[72px] truncate">{activeProfile.name}</span>
            </button>

            {profileAllRecords.length > 0 && (
              <button
                type="button"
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
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 sm:px-6 pb-24 print:p-0 print:pb-0">
        {activeTab === 'home' && (
          <ScheduleAlerts
            checkups={regularCheckups}
            activeProfile={activeProfile}
            needsBackup={needsBackup}
            onNavigate={setActiveTab}
          />
        )}
        {activeTab === 'yearly' && (
          <YearlyView
            checkups={regularCheckups}
            activeProfile={activeProfile}
            onDataChanged={markDataModified}
          />
        )}
        {activeTab === 'body' && (
          <BodyCompositionView
            checkups={profileAllRecords}
            activeProfile={activeProfile}
            onDataChanged={markDataModified}
          />
        )}
        {activeTab === 'compare' && <CompareView checkups={regularCheckups} />}
        {activeTab === 'upload' && (
          <PdfUploader
            checkups={profileAllRecords}
            activeProfile={activeProfile}
            needsBackup={needsBackup}
            onBackupDone={markBackupDone}
            onDataChanged={markDataModified}
            onSaved={(savedType) => setActiveTab(savedType === 'inbody' ? 'body' : 'yearly')}
          />
        )}
      </main>

      {/* 가족 프로필 전환 · 관리 모달 */}
      {showProfileModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-3"
          onClick={() => setShowProfileModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-600" /> 가족 프로필 전환 · 관리
                </h2>
                <p className="text-[11px] text-slate-500">
                  가족 구성원별로 건강검진 기록과 연령·성별 추천을 분리 관리합니다.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              {/* 저장된 프로필 목록 */}
              <div className="space-y-2">
                {profiles.map((p) => {
                  const isCurrent = p.id === activeProfile.id;
                  const recCount = allCheckups.filter(
                    (c) => (c.profileId || 'default') === p.id
                  ).length;

                  return (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'bg-blue-50/70 border-blue-300'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectProfile(p)}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-extrabold text-slate-900">{p.name}</span>
                          {isCurrent && (
                            <span className="text-[10px] font-bold bg-blue-600 text-white px-1.5 py-0.5 rounded-full inline-flex items-center gap-0.5">
                              <Check className="w-2.5 h-2.5" /> 사용중
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {p.birthYear ? `${p.birthYear}년생` : '출생연도 미입력'} ·{' '}
                          {p.gender === 'female' ? '여성' : '남성'} · 기록 {recCount}건
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setProfileForm({
                              editingId: p.id,
                              name: p.name,
                              birthYear: p.birthYear ? String(p.birthYear) : '',
                              gender: p.gender || 'male',
                            })
                          }
                          className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                          title="수정"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {p.id !== 'default' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteProfile(p)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                            title="삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 새 가족 추가 / 수정 폼 */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <UserPlus className="w-3.5 h-3.5 text-blue-600" />
                    {profileForm.editingId ? '프로필 정보 수정' : '새 가족 프로필 추가'}
                  </span>
                  {profileForm.editingId && (
                    <button
                      type="button"
                      onClick={() =>
                        setProfileForm({ editingId: null, name: '', birthYear: '', gender: 'male' })
                      }
                      className="text-[11px] text-slate-500 underline"
                    >
                      추가 모드로 전환
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={profileForm.name}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="이름 (예: 배우자, 아버지)"
                    className="px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <input
                    type="number"
                    value={profileForm.birthYear}
                    onChange={(e) =>
                      setProfileForm((prev) => ({ ...prev, birthYear: e.target.value }))
                    }
                    placeholder="출생연도 (예: 1984)"
                    className="px-3 py-2 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex bg-white border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setProfileForm((prev) => ({ ...prev, gender: 'male' }))}
                      className={`px-3 py-1.5 rounded-md font-bold ${
                        profileForm.gender === 'male'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      남성
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileForm((prev) => ({ ...prev, gender: 'female' }))}
                      className={`px-3 py-1.5 rounded-md font-bold ${
                        profileForm.gender === 'female'
                          ? 'bg-rose-500 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      여성
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold"
                  >
                    {profileForm.editingId ? '수정 저장' : '추가 · 전환'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 기록 선택·부분 삭제 모달 */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {activeProfile.name} · 저장된 기록 삭제
                </h2>
                <p className="text-[11px] text-slate-500">
                  지울 기록을 개별 삭제하거나 체크해 선택 삭제하세요.
                </p>
              </div>
              <button
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {profileAllRecords.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                삭제할 기록이 없습니다.
              </div>
            ) : (
              <>
                <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <button
                    onClick={toggleSelectAll}
                    className="flex items-center gap-1.5 font-semibold text-slate-700"
                  >
                    {selectedIds.length === profileAllRecords.length ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                    전체 선택 ({selectedIds.length}/{profileAllRecords.length})
                  </button>
                  <button
                    onClick={handleClearProfileRecords}
                    className="text-red-600 font-semibold hover:underline"
                  >
                    전체 초기화
                  </button>
                </div>

                <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
                  {profileAllRecords.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    const isInbody = item.recordType === 'inbody';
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
                            <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                                  isInbody
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-blue-50 text-blue-700'
                                }`}
                              >
                                {isInbody ? '인바디' : '종합검진'}
                              </span>
                              <span>
                                {isInbody
                                  ? String(item.meta?.date || item.meta?.year).slice(0, 7)
                                  : `${item.meta?.year}년`}
                              </span>
                              <span className="text-xs font-normal text-slate-500">
                                ({item.meta?.date || '-'})
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {item.meta?.hospital || '기관 미상'} · 수치 {item.metrics?.length || 0}개
                              {!isInbody && ` · 영상 ${item.procedures?.length || 0}건`}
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
                    선택한 {selectedIds.length}건 삭제
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 하단 반응형 내비게이션 바 */}
      <nav className="fixed bottom-0 left-0 right-0 w-full bg-white border-t border-slate-200 px-2 py-2 z-20 print:hidden">
        <div className="max-w-5xl mx-auto flex justify-around">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center gap-1 px-3 py-1 rounded-lg transition-colors relative ${
                  isActive ? 'text-blue-600 font-semibold' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px]">{tab.label}</span>
                {tab.id === 'upload' && needsBackup && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-500 absolute top-1 right-2.5"
                    title="백업이 필요한 새 기록 있음"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}