import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  User,
  Save,
  CalendarClock,
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  TrendingDown,
  TrendingUp,
  MessageSquareHeart,
  CheckCircle2,
  Loader2,
  Download,
  FilePlus,
  Stethoscope,
} from 'lucide-react';
import { db } from '../db/database';
import { getRecommendedScreenings } from '../data/recommendedScreenings';
import { generateAiHealthCoaching } from '../services/geminiParser';

const DEFAULT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
];

export default function ScheduleAlerts({
  checkups = [],
  activeProfile,
  needsBackup = false,
  onNavigate,
}) {
  const currentYear = new Date().getFullYear();
  const profileId = activeProfile?.id || 'default';
  const intervalSettingKey = `customIntervals_${profileId}`;
  const coachingSettingKey = `aiCoaching_${profileId}`;

  const settingsRows = useLiveQuery(() => db.settings.toArray(), []) || [];
  const settingsMap = useMemo(() => {
    const map = {};
    for (const r of settingsRows) map[r.key] = r.value;
    return map;
  }, [settingsRows]);

  const [birthYear, setBirthYear] = useState('');
  const [gender, setGender] = useState('male');
  const [profileSavedMsg, setProfileSavedMsg] = useState('');

  // AI 다개년 종합 코칭 상태
  const [coachingLoading, setCoachingLoading] = useState(false);
  const [coachingStatus, setCoachingStatus] = useState('');
  const [coachingError, setCoachingError] = useState('');

  useEffect(() => {
    setBirthYear(activeProfile?.birthYear ? String(activeProfile.birthYear) : '');
    setGender(activeProfile?.gender || 'male');
    setCoachingError('');
  }, [activeProfile?.id, activeProfile?.birthYear, activeProfile?.gender]);

  const customIntervals = useMemo(() => {
    if (settingsMap[intervalSettingKey]) return settingsMap[intervalSettingKey];
    if (profileId === 'default' && settingsMap.customIntervals) {
      return settingsMap.customIntervals;
    }
    return {};
  }, [settingsMap, intervalSettingKey, profileId]);

  const savedCoaching = settingsMap[coachingSettingKey] || null;

  // 나이·성별 저장 (가족 프로필 목록과 userProfile 동시 갱신)
  const handleSaveProfile = async () => {
    const numericBirth = birthYear.trim() ? Number(birthYear.trim()) : '';
    if (numericBirth !== '' && (numericBirth < 1920 || numericBirth > currentYear)) {
      window.alert(`올바른 출생연도(1920~${currentYear})를 입력해 주세요.`);
      return;
    }

    const existingList = Array.isArray(settingsMap.profiles)
      ? settingsMap.profiles
      : [{ id: 'default', name: activeProfile?.name || '본인', birthYear: '', gender: 'male' }];

    const nextProfiles = existingList.map((p) =>
      p.id === profileId ? { ...p, birthYear: numericBirth, gender } : p
    );

    await db.settings.put({ key: 'profiles', value: nextProfiles });
    await db.settings.put({
      key: 'userProfile',
      value: { birthYear: numericBirth, gender },
    });
    await db.settings.put({ key: 'lastModifiedAt', value: Date.now() });

    setProfileSavedMsg('나이·성별 기준이 저장되어 맞춤 권장 검진이 갱신되었습니다.');
    setTimeout(() => setProfileSavedMsg(''), 3000);
  };

  // PDF에서 추출된 내시경·영상 검사별 최신 수검 이력 집계
  const procedureSchedules = useMemo(() => {
    const map = new Map();
    const sortedAsc = [...checkups].sort((a, b) => (a.meta?.year || 0) - (b.meta?.year || 0));

    for (const c of sortedAsc) {
      const y = Number(c.meta?.year) || currentYear;
      for (const p of c.procedures || []) {
        const key = String(p.code || p.name).toUpperCase();
        map.set(key, {
          key,
          name: p.name,
          category: p.category || '영상',
          lastYear: y,
          finding: p.finding || '',
          recommendation: p.recommendation || '',
          status: p.status || '정상',
          defaultInterval: Math.max(1, Math.min(10, Number(p.intervalYears) || 1)),
        });
      }
    }

    return Array.from(map.values())
      .map((item) => {
        const interval = Number(customIntervals[item.key]) || item.defaultInterval;
        const nextDueYear = item.lastYear + interval;
        const diff = nextDueYear - currentYear;
        let urgency = 'ok';
        let badge = `${nextDueYear}년 예정`;
        if (diff < 0) {
          urgency = 'overdue';
          badge = `${Math.abs(diff)}년 경과 (${nextDueYear}년 권장)`;
        } else if (diff === 0) {
          urgency = 'due';
          badge = `올해(${currentYear}년) 검진 대상`;
        }
        return { ...item, interval, nextDueYear, diff, urgency, badge };
      })
      .sort((a, b) => a.diff - b.diff);
  }, [checkups, customIntervals, currentYear]);

  const handleChangeInterval = async (procKey, nextVal) => {
    const num = Math.max(1, Math.min(10, Number(nextVal) || 1));
    const updated = { ...customIntervals, [procKey]: num };
    await db.settings.put({ key: intervalSettingKey, value: updated });
    await db.settings.put({ key: 'lastModifiedAt', value: Date.now() });
  };

  // [8번] 나이·성별 맞춤 미수검 권장 검진 (기존 기록 중복 자동 제거)
  const { age, missingItems, coveredCount } = useMemo(
    () =>
      getRecommendedScreenings({
        birthYear: birthYear || activeProfile?.birthYear,
        gender,
        checkups,
      }),
    [birthYear, activeProfile?.birthYear, gender, checkups]
  );

  // [10-3번] AI 다개년 종합 코칭 실행
  const handleRunAiCoaching = async () => {
    setCoachingError('');
    const apiKey =
      settingsMap.geminiApiKey ||
      settingsMap.apiKey ||
      settingsMap.gemini_api_key ||
      localStorage.getItem('geminiApiKey') ||
      '';
    const model = settingsMap.geminiModel || DEFAULT_FALLBACK_MODELS[0];

    if (!apiKey) {
      setCoachingError('먼저 [PDF추가] 탭에서 Gemini API 키를 입력하고 저장해 주세요.');
      return;
    }

    setCoachingLoading(true);
    setCoachingStatus('다개년 검진 데이터를 정리 중입니다...');
    try {
      const report = await generateAiHealthCoaching({
        checkups,
        activeProfile: {
          ...activeProfile,
          birthYear: birthYear || activeProfile?.birthYear,
          gender,
        },
        apiKey,
        model,
        fallbackModels: DEFAULT_FALLBACK_MODELS.filter((m) => m !== model),
        onStatus: (msg) => setCoachingStatus(msg),
      });

      await db.settings.put({ key: coachingSettingKey, value: report });
      setCoachingStatus('');
    } catch (err) {
      setCoachingError(err?.message || 'AI 코칭 생성 중 오류가 발생했습니다.');
    } finally {
      setCoachingLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* [10-5번] 미백업 리마인더 배지 */}
      {needsBackup && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-amber-900">
            <Download className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>미백업 변경사항이 있습니다.</strong> 브라우저 데이터 초기화에 대비해 JSON 백업을 권장합니다.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('upload')}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0"
          >
            지금 백업하기
          </button>
        </section>
      )}

      {/* 1. 대상자 나이·성별 기준 설정 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <User className="w-4 h-4 text-blue-600" /> {activeProfile?.name || '본인'} 나이 · 성별 기준
          </h2>
          <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full">
            {age !== null ? `만 ${age}세 · ${gender === 'female' ? '여성' : '남성'}` : '미입력'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="number"
            value={birthYear}
            onChange={(e) => setBirthYear(e.target.value)}
            placeholder="출생연도 (예: 1984)"
            className="w-36 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-none focus:border-blue-500"
          />

          <div className="flex bg-slate-100 rounded-xl p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setGender('male')}
              className={`px-3 py-1.5 rounded-lg font-bold ${
                gender === 'male' ? 'bg-blue-600 text-white' : 'text-slate-600'
              }`}
            >
              남성
            </button>
            <button
              type="button"
              onClick={() => setGender('female')}
              className={`px-3 py-1.5 rounded-lg font-bold ${
                gender === 'female' ? 'bg-rose-500 text-white' : 'text-slate-600'
              }`}
            >
              여성
            </button>
          </div>

          <button
            type="button"
            onClick={handleSaveProfile}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" /> 저장 · 적용
          </button>
        </div>

        {profileSavedMsg && (
          <p className="text-[11px] font-bold text-emerald-600">{profileSavedMsg}</p>
        )}
      </section>

      {/* 2. [10-3번] AI 다개년 종합 코칭 카드 */}
      {checkups.length > 0 && (
        <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                <Sparkles className="w-4 h-4 text-violet-600" /> AI 다개년 종합 건강 코칭
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                누적된 {checkups.length}개년 수치 변화를 분석해 악화·개선 지표와 의사 질문 3가지를 정리합니다.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunAiCoaching}
              disabled={coachingLoading}
              className="px-3 py-2 bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              {coachingLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> 분석 중...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />{' '}
                  {savedCoaching ? '코칭 다시 분석' : 'AI 코칭 생성'}
                </>
              )}
            </button>
          </div>

          {coachingStatus && (
            <div className="bg-violet-50 border border-violet-200 rounded-xl p-2.5 text-xs font-semibold text-violet-700 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{coachingStatus}</span>
            </div>
          )}

          {coachingError && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-2.5 text-xs font-semibold text-red-700">
              {coachingError}
            </div>
          )}

          {savedCoaching && (
            <div className="space-y-3 pt-1">
              <div className="bg-violet-50/70 border border-violet-100 rounded-xl p-3 text-xs text-slate-800 leading-relaxed">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-extrabold text-violet-800">종합 흐름 요약</span>
                  <span className="text-[10px] text-slate-400">
                    {savedCoaching.generatedAt} 분석 ({savedCoaching.analyzedYears?.join('·')}년)
                  </span>
                </div>
                <p>{savedCoaching.overallSummary}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {/* 주의·악화 추세 */}
                <div className="bg-rose-50/60 border border-rose-100 rounded-xl p-3 space-y-2">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-rose-700">
                    <TrendingUp className="w-3.5 h-3.5" /> 주의·관리 필요 지표
                  </div>
                  {savedCoaching.worseningTrends?.length > 0 ? (
                    <ul className="space-y-1.5 text-[11px] text-slate-700">
                      {savedCoaching.worseningTrends.map((t, idx) => (
                        <li key={idx} className="bg-white/80 rounded-lg p-2">
                          <div className="font-bold text-slate-900">
                            {t.name}{' '}
                            <span className="text-rose-600 font-semibold">({t.change})</span>
                          </div>
                          <div className="text-slate-600 mt-0.5">{t.advice}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">뚜렷한 악화 추세 지표가 없습니다.</p>
                  )}
                </div>

                {/* 개선·우수 지표 */}
                <div className="bg-emerald-50/60 border border-emerald-100 rounded-xl p-3 space-y-2">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-emerald-700">
                    <TrendingDown className="w-3.5 h-3.5" /> 개선·우수 유지 지표
                  </div>
                  {savedCoaching.improvingTrends?.length > 0 ? (
                    <ul className="space-y-1.5 text-[11px] text-slate-700">
                      {savedCoaching.improvingTrends.map((t, idx) => (
                        <li key={idx} className="bg-white/80 rounded-lg p-2">
                          <div className="font-bold text-slate-900">
                            {t.name}{' '}
                            <span className="text-emerald-600 font-semibold">({t.change})</span>
                          </div>
                          <div className="text-slate-600 mt-0.5">{t.advice}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500">양호한 지표를 계속 유지 중입니다.</p>
                  )}
                </div>
              </div>

              {/* 다음 진료 시 의사에게 물어볼 질문 3가지 */}
              {savedCoaching.doctorQuestions?.length > 0 && (
                <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3 space-y-1.5">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-blue-800">
                    <MessageSquareHeart className="w-3.5 h-3.5" /> 다음 진료 시 의사에게 물어볼 질문
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-700">
                    {savedCoaching.doctorQuestions.map((q, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {q}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {savedCoaching.lifestyleTips?.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                  <div className="text-xs font-extrabold text-slate-800">실천 행동 팁</div>
                  <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-600">
                    {savedCoaching.lifestyleTips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 3. PDF 수검 기록 기반 차기 검진 일정 알림 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <CalendarClock className="w-4 h-4 text-blue-600" /> 내 수검 이력 기반 차기 검진 알림
          </h2>
          <span className="text-[11px] text-slate-400">주기(년) 직접 변경 가능</span>
        </div>

        {checkups.length === 0 ? (
          <div className="p-5 bg-slate-50 rounded-xl text-center space-y-2.5">
            <Bell className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-700">등록된 종합 건강검진 기록이 없습니다.</p>
            <p className="text-[11px] text-slate-500">
              PDF·사진을 추가하거나 백업 JSON을 불러오면 검진 주기와 알림이 자동 생성됩니다.
            </p>
            <button
              type="button"
              onClick={() => onNavigate?.('upload')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold"
            >
              <FilePlus className="w-3.5 h-3.5" /> PDF · 사진 추가 / 백업 불러오기
            </button>
          </div>
        ) : procedureSchedules.length === 0 ? (
          <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4 text-center">
            기록된 내시경·영상 검사 이력이 아직 없습니다.
          </p>
        ) : (
          <div className="space-y-2">
            {procedureSchedules.map((item) => (
              <div
                key={item.key}
                className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                  item.urgency === 'overdue'
                    ? 'bg-rose-50/70 border-rose-200'
                    : item.urgency === 'due'
                    ? 'bg-amber-50/70 border-amber-200'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-extrabold text-slate-900">{item.name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.urgency === 'overdue'
                          ? 'bg-rose-600 text-white'
                          : item.urgency === 'due'
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    최근 수검: <strong>{item.lastYear}년</strong> ({item.status})
                    {item.finding ? ` · ${item.finding}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <select
                    value={item.interval}
                    onChange={(e) => handleChangeInterval(item.key, e.target.value)}
                    className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700"
                    title="권장 검진 주기(년)"
                  >
                    {[1, 2, 3, 4, 5, 10].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}년 주기
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. [8번] 나이·성별 맞춤 미수검 필수·권장 검진 추천 (기존 항목 중복 자동 제외) */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Stethoscope className="w-4 h-4 text-emerald-600" /> 놓치기 쉬운 맞춤 권장 검진
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              이미 PDF에 기록된 검사는 자동 제외하고, 나이·성별 기준 미수검 항목만 추천합니다.
            </p>
          </div>
          {age !== null && (
            <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full">
              기존 충족 {coveredCount}건 · 미확인 {missingItems.length}건
            </span>
          )}
        </div>

        {age === null ? (
          <div className="bg-slate-50 rounded-xl p-4 text-xs text-slate-500 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>상단에 출생연도와 성별을 입력하고 [저장 · 적용]을 누르면 맞춤 권장 검진이 표시됩니다.</span>
          </div>
        ) : missingItems.length === 0 ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-800 font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>만 {age}세 {gender === 'female' ? '여성' : '남성'} 기준 주요 권장 검진 항목을 모두 챙기고 계십니다.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {missingItems.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        item.type === '국가필수'
                          ? 'bg-blue-600 text-white'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.type}
                    </span>
                    <span className="font-extrabold text-slate-900">{item.name}</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-500">
                    권장 주기: {item.intervalText}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{item.reason}</p>
              </div>
            ))}
            <p className="text-[10px] text-slate-400 pt-1 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              기준: 국민건강보험공단 국가건강검진 및 국내 주요 의학회 권장 가이드라인 (2026년 12월 기준)
            </p>
          </div>
        )}
      </section>
    </div>
  );
}