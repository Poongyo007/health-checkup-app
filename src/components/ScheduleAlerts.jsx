import { useState, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Calendar,
  User,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Save,
  Minus,
  Plus,
  FilePlus,
  Info,
  ArrowDown,
} from 'lucide-react';
import { db } from '../db/database';
import MetricInfoModal from './MetricInfoModal';

// 나이·성별·소견 기반 권장 주기 계산 엔진 (대한민국 건강검진 일반 기준)
function getRecommendedGuideline(proc, age, gender) {
  const name = String(proc?.name || '').toLowerCase();
  const code = String(proc?.code || '').toLowerCase();
  const finding = String(proc?.finding || '').toLowerCase();
  const recText = String(proc?.recommendation || '').toLowerCase();
  const text = `${name} ${code}`;
  const clinical = `${finding} ${recText}`;

  const genderLabel = gender === 'female' ? '여성' : '남성';
  const ageLabel = age !== null ? `만 ${age}세 ${genderLabel}` : `${genderLabel} 기본`;
  const hasAge = age !== null;

  if (text.includes('위내시경') || text.includes('위장') || text.includes('gastro')) {
    if (clinical.includes('추적') || clinical.includes('궤양') || clinical.includes('장상피')) {
      return { years: 1, reason: `${ageLabel} · 소견 추적관찰 권장` };
    }
    if (!hasAge || age >= 40) {
      return { years: 2, reason: `${ageLabel} · 국가암검진 기준(만 40세↑)` };
    }
    return { years: 3, reason: `${ageLabel} · 40세 미만 일반 권장` };
  }

  if (text.includes('대장') || text.includes('colon')) {
    if (clinical.includes('용종') || clinical.includes('선종') || clinical.includes('절제')) {
      return { years: 3, reason: `${ageLabel} · 용종·선종 추적 권장` };
    }
    if (!hasAge || age >= 45) {
      return { years: 5, reason: `${ageLabel} · 정상 소견 표준 주기` };
    }
    return { years: 5, reason: `${ageLabel} · 무증상 정상 기준` };
  }

  if (text.includes('복부') || text.includes('간초음파') || text.includes('abdomen') || text.includes('liver')) {
    if (!hasAge || age >= 40 || clinical.includes('지방간') || clinical.includes('낭종') || clinical.includes('담석') || clinical.includes('결절')) {
      return { years: 1, reason: `${ageLabel} · 정기 추적 권장` };
    }
    return { years: 2, reason: `${ageLabel} · 40세 미만 정상 기준` };
  }

  if (text.includes('경동맥') || text.includes('carotid')) {
    if (clinical.includes('협착') || clinical.includes('플라크') || clinical.includes('동맥경화') || (hasAge && age >= 50)) {
      return { years: 1, reason: `${ageLabel} · 혈관 집중 관리 권장` };
    }
    if (!hasAge || age >= 40) {
      return { years: 2, reason: `${ageLabel} · 40대 혈관 예방 권장` };
    }
    return { years: 3, reason: `${ageLabel} · 40세 미만 기본 기준` };
  }

  if (text.includes('갑상선') || text.includes('thyroid')) {
    if (clinical.includes('결절') || clinical.includes('낭종') || clinical.includes('추적')) {
      return { years: 1, reason: `${ageLabel} · 결절·낭종 추적 권장` };
    }
    return { years: 2, reason: `${ageLabel} · 일반 정기 권장` };
  }

  if (text.includes('전립선') || text.includes('prostate')) {
    if (gender === 'female') {
      return { years: null, reason: '남성 전용 검진 항목' };
    }
    if (!hasAge || age >= 50 || clinical.includes('비대')) {
      return { years: 1, reason: `${ageLabel} · 50세↑ 매년 관리 권장` };
    }
    return { years: 2, reason: `${ageLabel} · 40대 이하 예방 권장` };
  }

  if (text.includes('유방') || text.includes('mammo') || text.includes('breast')) {
    if (gender === 'male') {
      return { years: null, reason: '여성 전용 검진 항목' };
    }
    if (clinical.includes('결절') || clinical.includes('낭종') || clinical.includes('치밀')) {
      return { years: 1, reason: `${ageLabel} · 유소견·치밀유방 추적` };
    }
    return { years: 2, reason: `${ageLabel} · 국가암검진 기준(만 40세↑)` };
  }

  if (text.includes('자궁') || text.includes('난소') || text.includes('부인과') || text.includes('cervic') || text.includes('pelvic')) {
    if (gender === 'male') {
      return { years: null, reason: '여성 전용 검진 항목' };
    }
    return { years: 2, reason: `${ageLabel} · 국가암검진 기준(만 20세↑)` };
  }

  if (text.includes('흉부 ct') || text.includes('흉부ct') || text.includes('폐 ct') || text.includes('chest_ct') || text.includes('chest ct')) {
    if (clinical.includes('결절') || clinical.includes('추적')) {
      return { years: 1, reason: `${ageLabel} · 폐결절 추적 권장` };
    }
    if (!hasAge || age >= 40) {
      return { years: 2, reason: `${ageLabel} · 40세↑ 정기 권장` };
    }
    return { years: 3, reason: `${ageLabel} · 40세 미만 기준` };
  }

  if (text.includes('뇌') || text.includes('brain') || text.includes('mra') || text.includes('mri')) {
    if (clinical.includes('동맥류') || clinical.includes('협착') || clinical.includes('추적')) {
      return { years: 1, reason: `${ageLabel} · 이상 소견 추적 권장` };
    }
    if (hasAge && age >= 50) {
      return { years: 3, reason: `${ageLabel} · 50세↑ 뇌혈관 권장` };
    }
    return { years: 5, reason: `${ageLabel} · 정상 소견 예방 기준` };
  }

  if (text.includes('골밀도') || text.includes('bmd') || text.includes('dexa')) {
    if (clinical.includes('골다공') || clinical.includes('골감소')) {
      return { years: 1, reason: `${ageLabel} · 골감소·골다공증 추적` };
    }
    if ((gender === 'female' && (!hasAge || age >= 54)) || (gender === 'male' && hasAge && age >= 65)) {
      return { years: 2, reason: `${ageLabel} · 연령 기준 정기 권장` };
    }
    return { years: 3, reason: `${ageLabel} · 일반 예방 권장` };
  }

  if (text.includes('심장') || text.includes('관상동맥') || text.includes('echo') || text.includes('coronary')) {
    if (clinical.includes('석회화') || clinical.includes('협착') || clinical.includes('추적')) {
      return { years: 1, reason: `${ageLabel} · 심혈관 추적 권장` };
    }
    if (!hasAge || age >= 45) {
      return { years: 3, reason: `${ageLabel} · 중년 심혈관 권장` };
    }
    return { years: 5, reason: `${ageLabel} · 45세 미만 기준` };
  }

  if (
    text.includes('x-ray') ||
    text.includes('엑스레이') ||
    text.includes('흉부촬영') ||
    text.includes('심전도') ||
    text.includes('ecg') ||
    text.includes('안저') ||
    text.includes('안압')
  ) {
    if (!hasAge || age >= 40) {
      return { years: 1, reason: `${ageLabel} · 매년 정기 검진 권장` };
    }
    return { years: 2, reason: `${ageLabel} · 기본 검진 권장` };
  }

  if (!hasAge || age >= 40) {
    return { years: 1, reason: `${ageLabel} · 일반 정기 검진 권장` };
  }
  return { years: 2, reason: `${ageLabel} · 기본 정기 검진 권장` };
}

export default function ScheduleAlerts({ checkups, onNavigate }) {
  const currentYear = new Date().getFullYear();
  const savedProfileRow = useLiveQuery(() => db.settings.get('userProfile'), []);

  const [birthYearInput, setBirthYearInput] = useState('');
  const [genderInput, setGenderInput] = useState('male');
  const [profileMsg, setProfileMsg] = useState('');

  const [editingKey, setEditingKey] = useState(null);
  const [editValue, setEditValue] = useState(1);
  const [highlightGroup, setHighlightGroup] = useState(null); // 'due' | 'upcoming' | null
  const [infoModalItem, setInfoModalItem] = useState(null);

  const cardRefs = useRef({});
  const highlightTimerRef = useRef(null);

  useEffect(() => {
    if (savedProfileRow?.value) {
      if (savedProfileRow.value.birthYear) {
        setBirthYearInput(String(savedProfileRow.value.birthYear));
      }
      if (savedProfileRow.value.gender) {
        setGenderInput(savedProfileRow.value.gender);
      }
    }
  }, [savedProfileRow]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const parsedBirthYear = Number(birthYearInput);
  const validBirthYear =
    parsedBirthYear >= 1920 && parsedBirthYear <= currentYear ? parsedBirthYear : null;
  const userAge = validBirthYear ? currentYear - validBirthYear : null;

  // 각 검사 항목별 가장 최신 이력 집계
  const scheduleItems = useMemo(() => {
    if (!checkups || checkups.length === 0) return [];

    const sortedCheckups = [...checkups].sort(
      (a, b) => (b.meta?.year || 0) - (a.meta?.year || 0)
    );
    const latestMap = new Map();

    for (const c of sortedCheckups) {
      const year = Number(c.meta?.year) || currentYear;
      (c.procedures || []).forEach((proc, idx) => {
        const key = String(proc.code || proc.name || `PROC_${idx}`).trim().toUpperCase();
        if (!latestMap.has(key)) {
          const intervalYears = Math.max(1, Math.min(10, Number(proc.intervalYears) || 1));
          const nextDueYear = Number(proc.nextDueYear) || year + intervalYears;
          latestMap.set(key, {
            key,
            checkupId: c.id,
            procIndex: idx,
            lastYear: year,
            lastDate: c.meta?.date || `${year}`,
            hospital: c.meta?.hospital || '검진기관 미상',
            intervalYears,
            nextDueYear,
            proc,
          });
        }
      });
    }

    return Array.from(latestMap.values()).sort((a, b) => {
      const diff = a.nextDueYear - b.nextDueYear;
      if (diff !== 0) return diff;
      return String(a.proc.name || '').localeCompare(String(b.proc.name || ''));
    });
  }, [checkups, currentYear]);

  // 프로필 저장 + 전 항목 나이·성별 권장 주기 자동 일괄 반영
  const handleSaveProfile = async () => {
    if (birthYearInput && !validBirthYear) {
      setProfileMsg('출생연도를 4자리 숫자(예: 1984)로 입력해 주세요.');
      return;
    }

    await db.settings.put({
      key: 'userProfile',
      value: {
        birthYear: validBirthYear || null,
        gender: genderInput,
      },
    });

    const updatesByCheckup = new Map();
    let updatedCount = 0;

    for (const item of scheduleItems) {
      const rec = getRecommendedGuideline(item.proc, userAge, genderInput);
      if (rec.years !== null) {
        if (!updatesByCheckup.has(item.checkupId)) {
          updatesByCheckup.set(item.checkupId, []);
        }
        updatesByCheckup.get(item.checkupId).push({
          procIndex: item.procIndex,
          intervalYears: rec.years,
          nextDueYear: item.lastYear + rec.years,
        });
        updatedCount += 1;
      }
    }

    for (const [checkupId, patches] of updatesByCheckup.entries()) {
      const target = await db.checkups.get(checkupId);
      if (!target || !Array.isArray(target.procedures)) continue;
      const patchMap = new Map(patches.map((p) => [p.procIndex, p]));
      const nextProcedures = target.procedures.map((proc, idx) => {
        const patch = patchMap.get(idx);
        return patch
          ? { ...proc, intervalYears: patch.intervalYears, nextDueYear: patch.nextDueYear }
          : proc;
      });
      await db.checkups.update(checkupId, { procedures: nextProcedures });
    }

    setEditingKey(null);
    setProfileMsg(
      updatedCount > 0
        ? `기준 저장 완료 · ${updatedCount}개 항목이 권장 주기로 자동 변경되었습니다.`
        : '나이·성별 기준이 저장되었습니다.'
    );
    setTimeout(() => setProfileMsg(''), 3500);
  };

  // 특정 항목의 검진 주기 업데이트 (직접 수정 / 개별 권장 적용 공용)
  const handleUpdateInterval = async (item, newInterval) => {
    const safeInterval = Math.max(1, Math.min(10, Number(newInterval) || 1));
    const target = await db.checkups.get(item.checkupId);
    if (!target || !Array.isArray(target.procedures)) return;

    const updatedProcedures = target.procedures.map((p, idx) => {
      if (idx !== item.procIndex) return p;
      return {
        ...p,
        intervalYears: safeInterval,
        nextDueYear: item.lastYear + safeInterval,
      };
    });

    await db.checkups.update(item.checkupId, { procedures: updatedProcedures });
    setEditingKey(null);
  };

  // 올해 필요·경과 / 내년 예정 요약 카드 클릭 시 해당 항목으로 부드럽게 스크롤 이동
  const scrollToGroup = (group) => {
    const targetItem =
      group === 'due'
        ? scheduleItems.find((item) => item.nextDueYear <= currentYear)
        : scheduleItems.find((item) => item.nextDueYear === currentYear + 1);

    if (!targetItem) return;

    const el = cardRefs.current[targetItem.key];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    setHighlightGroup(group);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => {
      setHighlightGroup(null);
    }, 2800);
  };

  const dueCount = scheduleItems.filter((item) => item.nextDueYear <= currentYear).length;
  const upcomingCount = scheduleItems.filter((item) => item.nextDueYear === currentYear + 1).length;

  return (
    <div className="space-y-4">
      {/* 1. 나이·성별 프로필 설정 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <User className="w-4 h-4 text-blue-600" /> 내 나이 · 성별 기준 설정
          </h2>
          {userAge !== null ? (
            <span className="text-[11px] font-bold bg-red-50 text-red-600 border border-red-200 px-2 py-0.5 rounded-full">
              만 {userAge}세 · {genderInput === 'female' ? '여성' : '남성'}
            </span>
          ) : (
            <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
              미입력
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            inputMode="numeric"
            value={birthYearInput}
            onChange={(e) => setBirthYearInput(e.target.value)}
            placeholder="출생연도 (예: 1984)"
            className="flex-1 min-w-[130px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:border-blue-500"
          />

          <div className="flex bg-slate-100 p-0.5 rounded-xl shrink-0">
            <button
              type="button"
              onClick={() => setGenderInput('male')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                genderInput === 'male' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              남성
            </button>
            <button
              type="button"
              onClick={() => setGenderInput('female')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                genderInput === 'female' ? 'bg-white text-rose-600 shadow-xs' : 'text-slate-500'
              }`}
            >
              여성
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveProfile}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
          >
            <Save className="w-3.5 h-3.5" /> 저장 · 자동적용
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          저장 버튼을 누르면 모든 검진 항목이{' '}
          <strong className="text-red-600">권장 추천 주기</strong>로 자동 변경됩니다. (개별 직접 수정도 가능)
        </p>
        {profileMsg && <p className="text-xs text-emerald-600 font-semibold">{profileMsg}</p>}
      </section>

      {/* 2. 요약 배너 (클릭 시 해당 항목으로 자동 스크롤 이동) */}
      {checkups.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => scrollToGroup('due')}
            disabled={dueCount === 0}
            className={`text-left bg-white rounded-2xl p-3.5 border shadow-xs transition-all ${
              dueCount > 0
                ? 'border-red-200 hover:border-red-400 hover:bg-red-50/40 active:scale-[0.98] cursor-pointer'
                : 'border-slate-200 opacity-75 cursor-default'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">올해 검진 필요·경과</span>
              {dueCount > 0 && <ArrowDown className="w-3.5 h-3.5 text-red-500" />}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <div className="flex items-baseline gap-1">
                <span className={`text-2xl font-extrabold ${dueCount > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                  {dueCount}
                </span>
                <span className="text-xs text-slate-500">건</span>
              </div>
              {dueCount > 0 && (
                <span className="text-[10px] font-bold text-red-500">눌러서 이동</span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => scrollToGroup('upcoming')}
            disabled={upcomingCount === 0}
            className={`text-left bg-white rounded-2xl p-3.5 border shadow-xs transition-all ${
              upcomingCount > 0
                ? 'border-blue-200 hover:border-blue-400 hover:bg-blue-50/40 active:scale-[0.98] cursor-pointer'
                : 'border-slate-200 opacity-75 cursor-default'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-500">내년({currentYear + 1}년) 예정</span>
              {upcomingCount > 0 && <ArrowDown className="w-3.5 h-3.5 text-blue-500" />}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-1">
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-extrabold text-blue-600">{upcomingCount}</span>
                <span className="text-xs text-slate-500">건</span>
              </div>
              {upcomingCount > 0 && (
                <span className="text-[10px] font-bold text-blue-500">눌러서 이동</span>
              )}
            </div>
          </button>
        </div>
      )}

      {/* 3. 데이터 없을 때 안내 */}
      {checkups.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center space-y-3">
          <Bell className="w-9 h-9 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-800">등록된 건강검진 기록이 없습니다.</p>
            <p className="text-xs text-slate-500">
              PDF를 추가하거나 백업 JSON을 불러오면 검진 주기와 알림이 자동 생성됩니다.
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700"
            >
              <FilePlus className="w-4 h-4" /> PDF 추가 / 백업 불러오기
            </button>
          )}
        </div>
      ) : scheduleItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center text-xs text-slate-500">
          저장된 검진 기록에 내시경·초음파·영상 검사 항목이 아직 없습니다.
        </div>
      ) : (
        /* 4. 항목별 주기 관리 및 권장 주기 카드 목록 */
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
              <Calendar className="w-3.5 h-3.5" /> 항목별 검진 주기 관리 ({scheduleItems.length}건)
            </h3>
            <span className="text-[11px] text-slate-400">항목명 클릭 시 설명 보기</span>
          </div>

          {scheduleItems.map((item) => {
            const yearsLeft = item.nextDueYear - currentYear;
            const isOverdue = yearsLeft < 0;
            const isDueNow = yearsLeft === 0;
            const isUpcoming = yearsLeft === 1;
            const isEditing = editingKey === item.key;

            const isHighlightedDue = highlightGroup === 'due' && (isOverdue || isDueNow);
            const isHighlightedUpcoming = highlightGroup === 'upcoming' && isUpcoming;

            const rec = getRecommendedGuideline(item.proc, userAge, genderInput);
            const hasDiffFromRec = rec.years !== null && rec.years !== item.intervalYears;

            return (
              <div
                key={item.key}
                ref={(el) => {
                  if (el) cardRefs.current[item.key] = el;
                }}
                className={`bg-white rounded-2xl p-4 border shadow-xs space-y-2.5 transition-all duration-300 ${
                  isHighlightedDue
                    ? 'border-red-500 ring-2 ring-red-400 bg-red-50/30'
                    : isHighlightedUpcoming
                    ? 'border-blue-500 ring-2 ring-blue-400 bg-blue-50/30'
                    : isOverdue || isDueNow
                    ? 'border-red-200'
                    : 'border-slate-200'
                }`}
              >
                {/* 상단: 검사명(클릭 시 설명 팝업) & 기한 상태 배지 */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setInfoModalItem(item.proc)}
                      className="flex items-center gap-1.5 flex-wrap text-left group"
                    >
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-semibold">
                        {item.proc.category || '영상'}
                      </span>
                      <span className="text-sm font-bold text-slate-900 group-hover:text-blue-600 underline decoration-slate-300 underline-offset-2">
                        {item.proc.name}
                      </span>
                      <Info className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 shrink-0" />
                    </button>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      최근 검진: {item.lastYear}년 ({item.hospital})
                    </p>
                  </div>

                  {isOverdue ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-600 text-white shrink-0">
                      <AlertTriangle className="w-3 h-3" /> {Math.abs(yearsLeft)}년 경과
                    </span>
                  ) : isDueNow ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-red-100 text-red-700 shrink-0">
                      <Bell className="w-3 h-3" /> 올해 검진
                    </span>
                  ) : isUpcoming ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 shrink-0">
                      <Clock className="w-3 h-3" /> 내년({item.nextDueYear}년)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> {item.nextDueYear}년 예정
                    </span>
                  )}
                </div>

                {/* 소견 요약 */}
                {item.proc.finding && (
                  <p className="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2 leading-relaxed">
                    {item.proc.finding}
                  </p>
                )}

                {/* 나이·성별 기반 권장 추천 주기 빨간색 강조 박스 */}
                <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-red-600">
                      {rec.years !== null
                        ? `권장 추천 주기: ${rec.years}년 (${item.lastYear + rec.years}년 예정)`
                        : '권장 대상 아님'}
                    </div>
                    <div className="text-[11px] text-red-500 truncate">{rec.reason}</div>
                  </div>
                  {hasDiffFromRec && (
                    <button
                      type="button"
                      onClick={() => handleUpdateInterval(item, rec.years)}
                      className="px-2.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold shrink-0"
                    >
                      {rec.years}년 적용
                    </button>
                  )}
                </div>

                {/* 현재 설정 주기 & 직접 수정 컨트롤 */}
                <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-700">
                    현재 설정:{' '}
                    <strong className="text-slate-900">{item.intervalYears}년 주기</strong>
                    <span className="text-slate-400 ml-1">→ {item.nextDueYear}년</span>
                  </div>

                  {!isEditing ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKey(item.key);
                        setEditValue(item.intervalYears);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> 직접 수정
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingKey(null)}
                      className="text-xs text-slate-400 font-semibold px-2 py-1"
                    >
                      취소
                    </button>
                  )}
                </div>

                {/* 직접 수정 펼침 패널 */}
                {isEditing && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">주기 직접 선택 (1~10년)</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditValue((v) => Math.max(1, v - 1))}
                          className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-12 text-center text-sm font-extrabold text-blue-700">
                          {editValue}년
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditValue((v) => Math.min(10, v + 1))}
                          className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex gap-1">
                        {[1, 2, 3, 5].map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => setEditValue(yr)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                              editValue === yr
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-slate-600 border-slate-200'
                            }`}
                          >
                            {yr}년
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUpdateInterval(item, editValue)}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold"
                      >
                        저장 ({item.lastYear + editValue}년)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* 항목 상세 설명 팝업 */}
      <MetricInfoModal item={infoModalItem} onClose={() => setInfoModalItem(null)} />
    </div>
  );
}