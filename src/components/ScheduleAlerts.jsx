import { useState } from 'react';
import { CalendarClock, AlertTriangle, CheckCircle2, Clock, Edit3, Check, X, Activity } from 'lucide-react';
import { db } from '../db/database';

export default function ScheduleAlerts({ checkups, onNavigate }) {
  const [editingCode, setEditingCode] = useState(null);
  const [editInterval, setEditInterval] = useState(1);

  const currentYear = new Date().getFullYear();
  const nextYear = currentYear + 1;

  if (checkups.length === 0) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center space-y-2">
        <CalendarClock className="w-10 h-10 text-slate-300 mx-auto" />
        <p className="text-sm font-semibold text-slate-700">등록된 건강검진 기록이 없습니다.</p>
        <p className="text-xs text-slate-500">
          상단 <strong>[샘플넣기]</strong>로 테스트하거나 <strong>PDF추가</strong> 탭에서 결과를 등록하세요.
        </p>
      </div>
    );
  }

  // 1. 최신 검진 기준 주의/이상 항목 요약
  const latestCheckup = checkups[0];
  const abnormalMetrics = (latestCheckup.metrics || []).filter((m) => m.status && m.status !== '정상');

  // 2. 모든 연도의 내시경·영상 항목 중 항목(code)별 가장 최근 기록만 집계
  const latestProcedureMap = new Map();
  // checkups는 최신 연도순 정렬되어 있으므로 먼저 나오는 항목이 가장 최신 기록
  for (const checkup of checkups) {
    for (const proc of checkup.procedures || []) {
      const key = proc.code || proc.name;
      if (!latestProcedureMap.has(key)) {
        const lastYear = checkup.meta?.year || currentYear;
        const interval = Number(proc.intervalYears) || 1;
        const dueYear = Number(proc.nextDueYear) || lastYear + interval;
        latestProcedureMap.set(key, {
          ...proc,
          key,
          lastYear,
          lastDate: checkup.meta?.date,
          checkupId: checkup.id,
          intervalYears: interval,
          nextDueYear: dueYear,
        });
      }
    }
  }

  const schedules = Array.from(latestProcedureMap.values()).sort(
    (a, b) => a.nextDueYear - b.nextDueYear
  );

  const overdueOrThisYear = schedules.filter((s) => s.nextDueYear <= currentYear);
  const dueNextYear = schedules.filter((s) => s.nextDueYear === nextYear);
  const upcomingLater = schedules.filter((s) => s.nextDueYear > nextYear);

  // 권장 주기 수동 수정 및 DB 저장
  const handleSaveInterval = async (item) => {
    const newInterval = Math.max(1, Math.min(10, Number(editInterval) || 1));
    const targetCheckup = await db.checkups.get(item.checkupId);
    if (!targetCheckup) return;

    const updatedProcedures = (targetCheckup.procedures || []).map((p) => {
      if ((p.code || p.name) === item.key) {
        return {
          ...p,
          intervalYears: newInterval,
          nextDueYear: item.lastYear + newInterval,
        };
      }
      return p;
    });

    await db.checkups.update(item.checkupId, { procedures: updatedProcedures });
    setEditingCode(null);
  };

  const renderScheduleCard = (item, tone) => {
    const isEditing = editingCode === item.key;
    const badgeStyles = {
      urgent: 'bg-red-100 text-red-700',
      next: 'bg-amber-100 text-amber-800',
      safe: 'bg-emerald-100 text-emerald-700',
    };

    return (
      <div
        key={item.key}
        className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-xs space-y-2"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                {item.category || '정밀검사'}
              </span>
              <h4 className="font-bold text-slate-900 text-sm">{item.name}</h4>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              최근 수검: <strong>{item.lastYear}년</strong> ({item.lastDate})
            </p>
          </div>
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${badgeStyles[tone]}`}>
            {item.nextDueYear}년 예정
          </span>
        </div>

        <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2">
          <span className="font-semibold text-slate-700">최근 소견:</span> {item.finding}
          {item.recommendation && (
            <span className="block text-blue-700 mt-0.5">권고: {item.recommendation}</span>
          )}
        </p>

        {/* 주기 수정 영역 */}
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-xs">
          {isEditing ? (
            <div className="flex items-center gap-2 w-full">
              <span className="text-slate-600">권장 주기:</span>
              <input
                type="number"
                min="1"
                max="10"
                value={editInterval}
                onChange={(e) => setEditInterval(e.target.value)}
                className="w-14 px-2 py-1 border border-blue-400 rounded text-center font-bold"
              />
              <span className="text-slate-600">년</span>
              <div className="ml-auto flex gap-1">
                <button
                  onClick={() => handleSaveInterval(item)}
                  className="p-1 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setEditingCode(null)}
                  className="p-1 bg-slate-200 text-slate-600 rounded hover:bg-slate-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <span className="text-slate-500">
                설정 주기: <strong className="text-slate-700">{item.intervalYears}년마다</strong>
              </span>
              <button
                onClick={() => {
                  setEditingCode(item.key);
                  setEditInterval(item.intervalYears);
                }}
                className="flex items-center gap-1 text-blue-600 font-medium hover:underline"
              >
                <Edit3 className="w-3 h-3" /> 주기 변경
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* 최신 검진 요약 배너 */}
      <section className="bg-gradient-to-br from-blue-600 to-blue-700 text-white rounded-2xl p-4 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-blue-100 text-xs font-medium">
            <Activity className="w-4 h-4" />
            최근 검진 ({latestCheckup.meta?.year}년)
          </div>
          <button
            onClick={() => onNavigate('yearly')}
            className="text-xs bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg font-medium"
          >
            전체 결과 보기
          </button>
        </div>
        <div className="text-sm font-medium leading-relaxed">
          {latestCheckup.meta?.summary || '종합 소견 없음'}
        </div>
        <div className="flex gap-2 pt-1 text-xs">
          <span className="bg-white/15 px-2.5 py-1 rounded-lg">
            수치 항목 <strong>{latestCheckup.metrics?.length || 0}개</strong>
          </span>
          <span className={`px-2.5 py-1 rounded-lg ${abnormalMetrics.length > 0 ? 'bg-amber-400 text-slate-900 font-bold' : 'bg-emerald-400/25'}`}>
            주의·이상 <strong>{abnormalMetrics.length}건</strong>
          </span>
        </div>
      </section>

      {/* 올해 또는 기한 경과 항목 */}
      {overdueOrThisYear.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-600">
            <AlertTriangle className="w-4 h-4" />
            올해({currentYear}년) 수검 필요 ({overdueOrThisYear.length}건)
          </h3>
          <div className="space-y-2.5">
            {overdueOrThisYear.map((item) => renderScheduleCard(item, 'urgent'))}
          </div>
        </section>
      )}

      {/* 내년 수검 예정 항목 */}
      <section className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-700">
          <Clock className="w-4 h-4" />
          내년({nextYear}년) 받아야 할 검진 ({dueNextYear.length}건)
        </h3>
        {dueNextYear.length === 0 ? (
          <div className="bg-white rounded-xl p-4 border border-slate-200 text-xs text-slate-500 text-center">
            내년({nextYear}년)에 예정된 특수·내시경 검진이 없습니다.
          </div>
        ) : (
          <div className="space-y-2.5">
            {dueNextYear.map((item) => renderScheduleCard(item, 'next'))}
          </div>
        )}
      </section>

      {/* 내후년 이후 예정 항목 */}
      {upcomingLater.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            {nextYear + 1}년 이후 예정 ({upcomingLater.length}건)
          </h3>
          <div className="space-y-2.5">
            {upcomingLater.map((item) => renderScheduleCard(item, 'safe'))}
          </div>
        </section>
      )}
    </div>
  );
}