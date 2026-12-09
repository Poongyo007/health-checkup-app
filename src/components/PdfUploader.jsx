import { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Browser } from '@capacitor/browser';
import {
  FileUp,
  Key,
  Lock,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Download,
  Upload,
  Trash2,
  FileText,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import { db, exportBackupJson } from '../db/database';
import { parseCheckupPdf, fetchAvailableModels } from '../services/geminiParser';

const API_KEY_PAGE_URL = 'https://aistudio.google.com/apikey';

const DEFAULT_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (기본)' },
];

const DEPRECATED_MODELS = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-4-argon'];

export default function PdfUploader({ checkups, onSaved }) {
  const savedKeyRow = useLiveQuery(() => db.settings.get('geminiApiKey'), []);
  const savedModelRow = useLiveQuery(() => db.settings.get('geminiModel'), []);
  const cachedModelsRow = useLiveQuery(() => db.settings.get('cachedGeminiModels'), []);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [availableModels, setAvailableModels] = useState(DEFAULT_MODELS);
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [customModel, setCustomModel] = useState('');
  const [autoFallback, setAutoFallback] = useState(true);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [keySavedMsg, setKeySavedMsg] = useState('');
  const [urlCopied, setUrlCopied] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  const [pdfPassword, setPdfPassword] = useState('');
  const [showPdfPassword, setShowPdfPassword] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [draft, setDraft] = useState(null);
  const [usedModelName, setUsedModelName] = useState('');
  const [backupMsg, setBackupMsg] = useState('');

  const fileInputRef = useRef(null);
  const backupInputRef = useRef(null);

  useEffect(() => {
    if (savedKeyRow?.value) setApiKeyInput(savedKeyRow.value);
  }, [savedKeyRow]);

  useEffect(() => {
    if (Array.isArray(cachedModelsRow?.value) && cachedModelsRow.value.length > 0) {
      setAvailableModels(cachedModelsRow.value);
    }
  }, [cachedModelsRow]);

  useEffect(() => {
    const saved = savedModelRow?.value;
    const list =
      Array.isArray(cachedModelsRow?.value) && cachedModelsRow.value.length > 0
        ? cachedModelsRow.value
        : DEFAULT_MODELS;

    if (!saved || DEPRECATED_MODELS.includes(saved)) {
      setModel(list[0].id);
      return;
    }
    if (list.some((m) => m.id === saved)) {
      setModel(saved);
    } else {
      setModel('custom');
      setCustomModel(saved);
    }
  }, [savedModelRow, cachedModelsRow]);

  useEffect(() => {
    if (!isAnalyzing) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isAnalyzing]);

  const resolvedModel =
    model === 'custom'
      ? customModel.trim() || availableModels[0]?.id || 'gemini-3.5-flash-lite'
      : model;

  // Capacitor WebView에서도 첫 페이지로 돌아가지 않고 외부 브라우저로 열기
  const handleOpenApiKeyPage = async () => {
    try {
      await Browser.open({ url: API_KEY_PAGE_URL });
    } catch {
      window.open(API_KEY_PAGE_URL, '_blank', 'noopener,noreferrer');
    }
  };

  // 예비용 주소 복사 기능
  const handleCopyApiKeyUrl = async () => {
    try {
      await navigator.clipboard.writeText(API_KEY_PAGE_URL);
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 2000);
    } catch {
      window.prompt('아래 주소를 복사해 브라우저에 붙여넣으세요:', API_KEY_PAGE_URL);
    }
  };

  const handleRefreshModels = async () => {
    setErrorMsg('');
    const activeKey = apiKeyInput.trim() || savedKeyRow?.value || '';
    if (!activeKey) {
      setErrorMsg('먼저 Gemini API 키를 입력한 뒤 모델 목록을 불러와 주세요.');
      return;
    }

    setIsFetchingModels(true);
    try {
      const list = await fetchAvailableModels(activeKey);
      setAvailableModels(list);
      await db.settings.put({ key: 'geminiApiKey', value: activeKey });
      await db.settings.put({ key: 'cachedGeminiModels', value: list });

      if (model !== 'custom' && !list.some((m) => m.id === model)) {
        setModel(list[0].id);
        await db.settings.put({ key: 'geminiModel', value: list[0].id });
      }
      setKeySavedMsg(`가용 모델 ${list.length}개를 실시간으로 불러왔습니다.`);
      setTimeout(() => setKeySavedMsg(''), 3500);
    } catch (err) {
      setErrorMsg(err?.message || '가용 모델 목록을 불러오지 못했습니다.');
    } finally {
      setIsFetchingModels(false);
    }
  };

  const handleSaveApiConfig = async () => {
    await db.settings.put({ key: 'geminiApiKey', value: apiKeyInput.trim() });
    await db.settings.put({ key: 'geminiModel', value: resolvedModel });
    setKeySavedMsg(`기기에 안전하게 저장되었습니다. (모델: ${resolvedModel})`);
    setTimeout(() => setKeySavedMsg(''), 2500);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setErrorMsg('');
    setDraft(null);
    setUsedModelName('');
    setPdfPassword('');
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('PDF 파일만 업로드할 수 있습니다.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setErrorMsg('파일 크기가 20MB를 초과합니다. PDF 용량을 줄인 뒤 시도해 주세요.');
      return;
    }
    setSelectedFile(file);
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    setDraft(null);
    setUsedModelName('');

    const activeKey = apiKeyInput.trim() || savedKeyRow?.value || '';
    if (!activeKey) {
      setErrorMsg('먼저 상단에 Gemini API 키를 입력하고 저장해 주세요.');
      return;
    }
    if (!selectedFile) {
      setErrorMsg('분석할 건강검진 PDF 파일을 선택해 주세요.');
      return;
    }

    await db.settings.put({ key: 'geminiApiKey', value: activeKey });
    await db.settings.put({ key: 'geminiModel', value: resolvedModel });

    setIsAnalyzing(true);
    setStatusText('분석 준비 중...');

    try {
      let modelPool = availableModels;
      if (autoFallback && modelPool.length <= 1) {
        try {
          setStatusText('가용 모델 목록 확인 중...');
          const fetched = await fetchAvailableModels(activeKey);
          if (fetched.length > 0) {
            modelPool = fetched;
            setAvailableModels(fetched);
            await db.settings.put({ key: 'cachedGeminiModels', value: fetched });
          }
        } catch {
          // 목록 조회 실패 시 기본 선택 모델로만 진행
        }
      }

      const fallbackModels = autoFallback
        ? modelPool.map((m) => m.id).filter((id) => id !== resolvedModel)
        : [];

      const { checkup, usedModel } = await parseCheckupPdf({
        file: selectedFile,
        password: pdfPassword,
        apiKey: activeKey,
        model: resolvedModel,
        fallbackModels,
        existingCheckups: checkups,
        onStatus: (msg) => setStatusText(msg),
      });

      setDraft(checkup);
      setUsedModelName(usedModel);
    } catch (err) {
      setErrorMsg(err?.message || 'PDF 분석 중 오류가 발생했습니다.');
    } finally {
      setIsAnalyzing(false);
      setStatusText('');
    }
  };

  const updateDraftMeta = (field, value) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextMeta = {
        ...prev.meta,
        [field]: field === 'year' ? Number(value) || prev.meta.year : value,
      };
      const cleanDate = String(nextMeta.date || `${nextMeta.year}-01-01`).replace(/-/g, '_');
      return {
        ...prev,
        id: `checkup_${nextMeta.year}_${cleanDate}`,
        meta: nextMeta,
      };
    });
  };

  const removeDraftMetric = (idx) => {
    setDraft((prev) => ({
      ...prev,
      metrics: prev.metrics.filter((_, i) => i !== idx),
    }));
  };

  const removeDraftProcedure = (idx) => {
    setDraft((prev) => ({
      ...prev,
      procedures: prev.procedures.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    await db.checkups.put(draft);
    setDraft(null);
    setUsedModelName('');
    setSelectedFile(null);
    setPdfPassword('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (onSaved) onSaved();
  };

  const handleExportBackup = async () => {
    const jsonStr = await exportBackupJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `health-checkup-backup-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('백업 JSON 파일을 다운로드했습니다.');
    setTimeout(() => setBackupMsg(''), 3000);
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.checkups)) {
        throw new Error('올바른 건강검진 백업 파일 형식이 아닙니다.');
      }
      await db.checkups.bulkPut(parsed.checkups);
      if (Array.isArray(parsed.settings)) {
        await db.settings.bulkPut(parsed.settings);
      }
      setBackupMsg(`총 ${parsed.checkups.length}개년 데이터를 성공적으로 복원했습니다.`);
      setTimeout(() => setBackupMsg(''), 3500);
    } catch (err) {
      setErrorMsg(err?.message || '백업 파일 복원 중 오류가 발생했습니다.');
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const hasSavedKey = Boolean(savedKeyRow?.value);

  return (
    <div className="space-y-4">
      {/* 1. Gemini API 설정 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Key className="w-4 h-4 text-blue-600" /> Gemini API 설정
          </h2>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
              hasSavedKey ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            {hasSavedKey ? '키 저장됨' : '키 미등록'}
          </span>
        </div>

        <div className="space-y-2">
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="AIza... 로 시작하는 Gemini API 키 입력"
              className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex gap-1.5">
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-700 font-medium"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="custom">직접 입력 (모델 ID)</option>
            </select>
            <button
              type="button"
              onClick={handleRefreshModels}
              disabled={isFetchingModels}
              title="현재 API 키로 사용 가능한 최신 모델 목록 불러오기"
              className="px-2.5 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold hover:bg-blue-100 disabled:opacity-50 shrink-0 flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetchingModels ? 'animate-spin' : ''}`} />
              목록
            </button>
            <button
              type="button"
              onClick={handleSaveApiConfig}
              className="px-3 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 shrink-0"
            >
              저장
            </button>
          </div>

          {model === 'custom' && (
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder="예: gemini-3.5-flash-lite"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:border-blue-500"
            />
          )}

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={autoFallback}
              onChange={(e) => setAutoFallback(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>503 서버 혼잡 시 재시도(3회) 및 다른 가용 모델로 자동 전환</span>
          </label>

          {/* 외부 브라우저 키 발급 버튼 + 링크 복사 */}
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
            <span>키는 내 기기 내부에만 저장됩니다.</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyApiKeyUrl}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg font-semibold flex items-center gap-1"
              >
                {urlCopied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" /> 복사됨
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> 주소복사
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleOpenApiKeyPage}
                className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg font-bold flex items-center gap-1"
              >
                키 발급 <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>
          {keySavedMsg && <p className="text-xs text-emerald-600 font-semibold">{keySavedMsg}</p>}
        </div>
      </section>

      {/* 2. PDF 업로드 및 분석 실행 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <FileUp className="w-4 h-4 text-blue-600" /> 건강검진 PDF 자동 분석
        </h2>

        <label className="block border-2 border-dashed border-slate-300 hover:border-blue-400 rounded-xl p-5 text-center cursor-pointer transition-colors bg-slate-50/70">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          {selectedFile ? (
            <div className="space-y-1">
              <FileText className="w-7 h-7 text-blue-600 mx-auto" />
              <p className="text-sm font-bold text-slate-900 break-all">{selectedFile.name}</p>
              <p className="text-xs text-slate-500">
                크기: {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB (클릭하여 변경)
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <FileUp className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-700">건강검진 PDF 파일 선택</p>
              <p className="text-xs text-slate-400">일반 PDF 및 비밀번호가 걸린 PDF 모두 지원</p>
            </div>
          )}
        </label>

        {/* 암호 걸린 PDF 비밀번호 입력 옵션 */}
        <div className="space-y-1">
          <label className="flex items-center gap-1 text-xs font-semibold text-slate-600">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            PDF 비밀번호 <span className="font-normal text-slate-400">(암호 걸린 파일만 입력)</span>
          </label>
          <div className="relative">
            <input
              type={showPdfPassword ? 'text' : 'password'}
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="비번이 없으면 비워두세요 (예: 생년월일 6자리)"
              className="w-full pr-10 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowPdfPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showPdfPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          onClick={handleAnalyze}
          disabled={!selectedFile || isAnalyzing}
          className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              AI 자동 분석 진행 중... ({elapsedSec}초)
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              AI로 모든 항목 자동 추출하기
            </>
          )}
        </button>

        {isAnalyzing && (
          <div className="bg-blue-50 border border-blue-100 text-blue-700 rounded-xl px-3 py-2 text-xs text-center font-medium">
            {statusText || 'PDF 전체 항목을 분석하고 있습니다...'}
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-all">{errorMsg}</span>
          </div>
        )}
      </section>

      {/* 3. 분석 결과 검수 및 최종 저장 카드 */}
      {draft && (
        <section className="bg-white rounded-2xl p-4 border-2 border-blue-500 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-blue-700">
                <CheckCircle2 className="w-4 h-4" /> 추출 완료 · 저장 전 검수
              </h3>
              {usedModelName && (
                <p className="text-[11px] text-slate-400 mt-0.5">분석 모델: {usedModelName}</p>
              )}
            </div>
            <span className="text-xs font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full shrink-0">
              수치 {draft.metrics.length}개 · 영상 {draft.procedures.length}건
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="text-slate-500 block mb-1">검진 연도</label>
              <input
                type="number"
                value={draft.meta.year}
                onChange={(e) => updateDraftMeta('year', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-bold"
              />
            </div>
            <div>
              <label className="text-slate-500 block mb-1">검진일 (YYYY-MM-DD)</label>
              <input
                type="text"
                value={draft.meta.date}
                onChange={(e) => updateDraftMeta('date', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="col-span-2">
              <label className="text-slate-500 block mb-1">검진 병원명</label>
              <input
                type="text"
                value={draft.meta.hospital}
                onChange={(e) => updateDraftMeta('hospital', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
            <div className="col-span-2">
              <label className="text-slate-500 block mb-1">종합 소견</label>
              <textarea
                rows={2}
                value={draft.meta.summary}
                onChange={(e) => updateDraftMeta('summary', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          {draft.procedures.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-600">
                내시경 · 영상 소견 ({draft.procedures.length}건)
              </div>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {draft.procedures.map((p, idx) => (
                  <div key={idx} className="p-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800">
                        {p.name}{' '}
                        <span className="text-blue-600 font-normal">
                          ({p.intervalYears}년 주기 → {p.nextDueYear}년)
                        </span>
                      </div>
                      <p className="text-slate-500 truncate">{p.finding}</p>
                    </div>
                    <button
                      onClick={() => removeDraftProcedure(idx)}
                      className="text-slate-400 hover:text-red-500 p-1 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-600">
              수치·정성 항목 ({draft.metrics.length}개)
            </div>
            <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
              {draft.metrics.map((m, idx) => (
                <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded mr-1.5">
                      {m.category}
                    </span>
                    <span className="font-bold text-slate-800">{m.name}</span>
                    <span className="text-[10px] text-slate-400 ml-1">[{m.code}]</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-slate-900">
                      {m.displayValue} {m.unit}
                    </span>
                    <span className="text-[10px] text-slate-500">{m.status}</span>
                    <button
                      onClick={() => removeDraftMetric(idx)}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            onClick={handleSaveDraft}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" /> 로컬 DB에 최종 저장하기
          </button>
        </section>
      )}

      {/* 4. 데이터 백업 및 복원 (JSON) 카드 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">데이터 백업 및 복원 (JSON)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            기기 변경·앱 재설치 시 모든 검진 기록을 안전하게 옮길 수 있습니다.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={handleExportBackup}
            disabled={checkups.length === 0}
            className="py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Download className="w-4 h-4" /> 전체 백업 저장
          </button>
          <label className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-4 h-4" /> 백업 불러오기
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              className="hidden"
            />
          </label>
        </div>
        {backupMsg && <p className="text-xs text-emerald-600 font-semibold">{backupMsg}</p>}
      </section>
    </div>
  );
}