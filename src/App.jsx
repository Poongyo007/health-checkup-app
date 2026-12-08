import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Calendar,
  TrendingUp,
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
import TrendChart from './components/TrendChart';
import CompareView from './components/CompareView';
import PdfUploader from './components/PdfUploader';

const TABS = [
  { id: 'home', label: '홈·알림', icon: Bell },
  { id: 'yearly', label: '연도별', icon: Calendar },
  { id: 'trends', label: '항목추이', icon: TrendingUp },
  { id: 'compare', label: '연도비교', icon: GitCompare },
  { id: 'upload', label: 'PDF추가', icon: FilePlus },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const checkups =
    useLiveQuery(async () => {
      const list = await db.checkups.toArray();
      return list.sort((a, b) => (b.meta?.year || 0) - (a.meta?.year || 0));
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

  // 체크박스로 선택한 연도만 부분 삭제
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

  // 특정 연도 1건 즉시 삭제
  const handleDeleteOne = async (item) => {
    const label = `${item.meta?.year || ''}년 (${item.meta?.hospital || '검진기관 미상'})`;
    if (window.confirm(`${label} 기록을 삭제할까요?`)) {
      await db.checkups.delete(item.id);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
    }
  };

  // 전체 일괄 삭제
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

      {/* 메인 콘텐츠 영역 (폴드8 와이드 펼침 시 전체 폭 활용) */}
      <main className="flex-1 w-full max-w-5xl mx-auto p-4 sm:px-6 pb-24">
        {activeTab === 'home' && (
          <ScheduleAlerts checkups={checkups} onNavigate={setActiveTab} />
        )}
        {activeTab === 'yearly' && <YearlyView checkups={checkups} />}
        {activeTab === 'trends' && <TrendChart checkups={checkups} />}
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
                {/* 전체 선택 바 */}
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

                {/* 연도별 목록 */}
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

                {/* 하단 선택 삭제 실행 버튼 */}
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

      {/* 하단 모바일·태블릿 반응형 내비게이션 바 */}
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