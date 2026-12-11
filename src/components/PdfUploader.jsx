import { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Browser } from '@capacitor/browser';
import {
  Upload,
  Key,
  FileText,
  Image as ImageIcon,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  RefreshCw,
  ExternalLink,
  HelpCircle,
  Download,
  FolderOpen,
  Share2,
  Trash2,
  Save,
  X,
  Sparkles,
} from 'lucide-react';
import { db } from '../db/database';
import { parseCheckupPdf, fetchAvailableModels } from '../services/geminiParser';
import { APP_VERSION, APP_CREATOR, VERSION_UPDATED_AT } from '../constants/appInfo';

const API_KEY_PAGE_URL = '[https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)';

const DEFAULT_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (권장)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
];

function detectBackupPathGuide() {
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    return '내 파일(My Files) > 내장 메모리 > Download 폴더 (또는 크롬 우측 상단 ⋮ > 다운로드)';
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return '파일(Files) 앱 > 나의 iPhone(또는 iCloud Drive) > 다운로드 폴더';
  }
  if (/Mac OS X/i.test(ua)) {
    return 'Finder > 다운로드(Downloads) 폴더 (브라우저 단축키 Cmd + Option + L)';
  }
  return '내 PC > 다운로드(Downloads) 폴더 (브라우저 단축키 Ctrl + J로 즉시 열기)';
}

function isPdf(file) {
  if (!file) return false;
  return (
    String(file.type || '').toLowerCase() === 'application/pdf' ||
    String(file.name || '').toLowerCase().endsWith('.pdf')
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildFinalRecord(draftObj, profileId) {
  const rawDate = String(draftObj.meta?.date || '').trim();
  const year = Number(draftObj.meta?.year) || new Date().getFullYear();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : `${year}-01-01`;
  const effectiveType = draftObj.recordType === 'inbody' ? 'inbody' : 'checkup';

  let recordId;
  if (effectiveType === 'inbody') {
    const ym = safeDate.slice(0, 7).replace('-', '_');
    recordId = `inbody_${profileId}_${ym}_${safeDate.slice(8, 10)}`;
  } else {
    const baseId = `checkup_${year}_${safeDate.replace(/-/g, '_')}`;
    recordId = profileId === 'default' ? baseId : `${profileId}_${baseId}`;
  }

  return {
    ...draftObj,
    id: recordId,
    profileId,
    recordType: effectiveType,
    procedures: effectiveType === 'inbody' ? [] : draftObj.procedures || [],
    meta: {
      ...draftObj.meta,
      year,
      date: safeDate,
    },
  };
}

export default function PdfUploader({
  checkups = [],
  activeProfile,
  needsBackup = false,
  onBackupDone,
  onDataChanged,
  onSaved,
}) {
  const savedSettings = useLiveQuery(() => db.settings.toArray(), []) || [];

  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keySavedMsg, setKeySavedMsg] = useState('');
  const [showKeyGuideModal, setShowKeyGuideModal] = useState(false);

  const [models, setModels] = useState(DEFAULT_MODELS);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODELS[0].id);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelMsg, setModelMsg] = useState('');

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [pdfPassword, setPdfPassword] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [draft, setDraft] = useState(null);
  const [usedModelInfo, setUsedModelInfo] = useState('');
  const [batchResults, setBatchResults] = useState([]);

  const [backupResult, setBackupResult] = useState(null);
  const backupInputRef = useRef(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current || savedSettings.length === 0) return;
    const map = {};
    for (const row of savedSettings) map[row.key] = row.value;

    const foundKey =
      map.geminiApiKey ||
      map.apiKey ||
      map.gemini_api_key ||
      localStorage.getItem('geminiApiKey') ||
      '';
    if (foundKey) setApiKey(String(foundKey));

    const foundModel = map.geminiModel || map.selectedModel || map.model || '';
    if (foundModel) {
      setSelectedModel(String(foundModel));
      setModels((prev) =>
        prev.some((m) => m.id === foundModel)
          ? prev
          : [{ id: String(foundModel), label: String(foundModel) }, ...prev]
      );
    }

    initializedRef.current = true;
  }, [savedSettings]);

  const hasPdfSelected = selectedFiles.length > 0 && isPdf(selectedFiles[0]);
  const isMultiPdf = hasPdfSelected && selectedFiles.length >= 2;

  const handleSelectFiles = (e) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length === 0) return;
    setErrorMsg('');

    const pickedPdfs = picked.filter((f) => isPdf(f));
    const pickedImages = picked.filter(
      (f) =>
        !isPdf(f) &&
        (String(f.type || '').startsWith('image/') ||
          /\.(png|jpe?g|webp|heic|heif|bmp)$/i.test(f.name || ''))
    );

    if (pickedPdfs.length > 0) {
      setSelectedFiles((prev) => {
        const existingPdfs = prev.length > 0 && isPdf(prev[0]) ? prev : [];
        const merged = [...existingPdfs];
        for (const f of pickedPdfs) {
          if (!merged.some((x) => x.name === f.name && x.size === f.size)) merged.push(f);
        }
        return merged.slice(0, 10);
      });
    } else if (pickedImages.length > 0) {
      setSelectedFiles((prev) => {
        const existingImgs = prev.length > 0 && !isPdf(prev[0]) ? prev : [];
        const merged = [...existingImgs];
        for (const f of pickedImages) {
          if (!merged.some((x) => x.name === f.name && x.size === f.size)) merged.push(f);
        }
        return merged.slice(0, 10);
      });
    } else {
      setErrorMsg('PDF 또는 이미지(PNG, JPG, WEBP) 파일만 선택할 수 있습니다.');
    }
    e.target.value = '';
  };

  const handleSaveApiKey = async () => {
    const trimmed = apiKey.trim();
    await db.settings.put({ key: 'geminiApiKey', value: trimmed });
    await db.settings.put({ key: 'geminiModel', value: selectedModel });
    setKeySavedMsg(
      trimmed ? 'API 키와 모델 설정이 기기에 안전하게 저장되었습니다.' : 'API 키가 비워졌습니다.'
    );
    setTimeout(() => setKeySavedMsg(''), 3000);
  };

  const handleOpenApiKeyPage = async () => {
    try {
      await Browser.open({ url: API_KEY_PAGE_URL });
    } catch {
      window.open(API_KEY_PAGE_URL, '_blank', 'noopener,noreferrer');
    }
  };

  const handleRefreshModels = async () => {
    setErrorMsg('');
    setModelMsg('');
    const trimmed = apiKey.trim();
    if (!trimmed) {
      setErrorMsg('먼저 Gemini API 키를 입력해 주세요.');
      return;
    }

    setLoadingModels(true);
    try {
      const list = await fetchAvailableModels(trimmed);
      setModels(list);
      const nextModel = list.some((m) => m.id === selectedModel) ? selectedModel : list[0].id;
      setSelectedModel(nextModel);
      await db.settings.put({ key: 'geminiApiKey', value: trimmed });
      await db.settings.put({ key: 'geminiModel', value: nextModel });
      setModelMsg(`호출 가능한 최신 모델 ${list.length}개를 불러왔습니다.`);
    } catch (err) {
      setErrorMsg(err?.message || '모델 목록을 불러오지 못했습니다.');
    } finally {
      setLoadingModels(false);
    }
  };

  const handleStartParse = async () => {
    setErrorMsg('');
    setDraft(null);
    setBatchResults([]);

    if (!apiKey.trim()) {
      setErrorMsg('먼저 상단에 Gemini API 키를 입력하고 저장해 주세요.');
      return;
    }
    if (selectedFiles.length === 0) {
      setErrorMsg('분석할 PDF 또는 사진 파일을 먼저 선택해 주세요.');
      return;
    }

    await db.settings.put({ key: 'geminiApiKey', value: apiKey.trim() });
    await db.settings.put({ key: 'geminiModel', value: selectedModel });

    setIsParsing(true);
    const fallbackModels = models.map((m) => m.id).filter((id) => id !== selectedModel);

    // 1. 여러 개 PDF 일괄 순차 분석 (AI 자동 분류)
    if (isMultiPdf) {
      const collected = [];
      const runningCheckups = [...checkups];

      try {
        for (let i = 0; i < selectedFiles.length; i += 1) {
          const targetFile = selectedFiles[i];
          setStatusText(`[${i + 1}/${selectedFiles.length}] ${targetFile.name} 분석 시작...`);

          try {
            const { checkup, usedModel } = await parseCheckupPdf({
              files: [targetFile],
              password: pdfPassword,
              apiKey: apiKey.trim(),
              model: selectedModel,
              fallbackModels,
              existingCheckups: runningCheckups,
              onStatus: (msg) =>
                setStatusText(`[${i + 1}/${selectedFiles.length}] ${targetFile.name} · ${msg}`),
            });

            runningCheckups.push(checkup);
            collected.push({
              batchId: `batch_${i}_${Date.now()}`,
              fileName: targetFile.name,
              status: 'success',
              usedModel: usedModel || selectedModel,
              checkup,
              error: '',
            });
          } catch (fileErr) {
            collected.push({
              batchId: `batch_${i}_${Date.now()}`,
              fileName: targetFile.name,
              status: 'error',
              usedModel: '',
              checkup: null,
              error: fileErr?.message || 'PDF 분석 실패',
            });
          }

          setBatchResults([...collected]);
          if (i < selectedFiles.length - 1) await sleep(1200);
        }
        setStatusText('');
      } finally {
        setIsParsing(false);
      }
      return;
    }

    // 2. 단일 PDF 또는 사진 분석 (AI 자동 분류)
    setStatusText('AI가 문서를 자동 판별하고 분석 중입니다...');
    try {
      const { checkup, usedModel } = await parseCheckupPdf({
        files: selectedFiles,
        password: hasPdfSelected ? pdfPassword : '',
        apiKey: apiKey.trim(),
        model: selectedModel,
        fallbackModels,
        existingCheckups: checkups,
        onStatus: (msg) => setStatusText(msg),
      });

      setDraft(checkup);
      setUsedModelInfo(usedModel || selectedModel);
      setStatusText('');
    } catch (err) {
      setErrorMsg(err?.message || '파일 분석 중 오류가 발생했습니다.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleSaveDraftToDb = async () => {
    if (!draft) return;
    const profileId = activeProfile?.id || 'default';
    const finalRecord = buildFinalRecord(draft, profileId);

    await db.checkups.put(finalRecord);
    if (typeof onDataChanged === 'function') await onDataChanged();

    const savedType = finalRecord.recordType;
    setDraft(null);
    setSelectedFiles([]);
    onSaved?.(savedType);
  };

  const handleSaveBatchToDb = async () => {
    const validItems = batchResults.filter((r) => r.status === 'success' && r.checkup);
    if (validItems.length === 0) return;

    const profileId = activeProfile?.id || 'default';
    const recordsToSave = validItems.map((item) => buildFinalRecord(item.checkup, profileId));

    await db.checkups.bulkPut(recordsToSave);
    if (typeof onDataChanged === 'function') await onDataChanged();

    const allInbody = recordsToSave.every((r) => r.recordType === 'inbody');
    setBatchResults([]);
    setSelectedFiles([]);
    onSaved?.(allInbody ? 'inbody' : 'checkup');
  };

  const updateBatchItem = (batchId, updater) => {
    setBatchResults((prev) =>
      prev.map((item) => (item.batchId === batchId ? updater(item) : item))
    );
  };

  const buildBackupPayload = async () => {
    const allCheckups = await db.checkups.toArray();
    const allSettings = await db.settings.toArray();
    const today = new Date().toISOString().slice(0, 10);
    const fileName = `health-checkup-backup-${today}.json`;

    const payload = {
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      checkups: allCheckups,
      settings: allSettings,
    };

    return { fileName, jsonStr: JSON.stringify(payload, null, 2), count: allCheckups.length };
  };

  const handleExportBackup = async (preferShare = false) => {
    setBackupResult(null);
    try {
      const { fileName, jsonStr, count } = await buildBackupPayload();
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const file = new File([blob], fileName, { type: 'application/json' });

      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      if (
        (preferShare || isMobile) &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({
            title: '내 건강검진 수첩 백업',
            text: `건강검진·체성분 기록 ${count}건이 담긴 통합 백업 파일입니다.`,
            files: [file],
          });
          await onBackupDone?.();
          setBackupResult({
            type: 'success',
            title: `통합 백업 파일 공유 완료 (기록 ${count}건 포함)`,
            fileName,
            path: '방금 선택한 앱(카카오톡 나에게 보내기 · 구글 드라이브 · 내 파일 등)',
          });
          return;
        } catch (shareErr) {
          if (shareErr?.name === 'AbortError') return;
        }
      }

      // PC 크롬·엣지: 파일 저장 창으로 바탕화면·다운로드 등 모든 위치에 제한 없이 저장
      if (!preferShare && !isMobile && typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'JSON 백업 파일', accept: { 'application/json': ['.json'] } }],
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          await onBackupDone?.();
          const savedName = handle.name || fileName;
          setBackupResult({
            type: 'success',
            title: `통합 백업 파일 저장 완료 (기록 ${count}건 포함)`,
            fileName: savedName,
            path: '방금 저장 창에서 지정하신 위치에 정상 저장되었습니다. (웹 보안 정책상 OS 절대 경로 텍스트는 비공개)',
          });
          return;
        } catch (pickerErr) {
          if (pickerErr?.name === 'AbortError') return;
        }
      }

      // 범용 브라우저 폴백 (지연 해제 다운로드)
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();

      setTimeout(() => {
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 1500);
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 60000);

      await onBackupDone?.();
      setBackupResult({
        type: 'success',
        title: `통합 백업 파일 다운로드 완료 (기록 ${count}건 포함)`,
        fileName,
        path: detectBackupPathGuide(),
      });
    } catch (err) {
      setBackupResult({
        type: 'error',
        title: '백업 저장 중 오류가 발생했습니다.',
        path: err?.message || '다시 시도하거나 [카톡·드라이브 공유] 버튼을 이용해 주세요.',
      });
    }
  };

  const handleImportBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupResult(null);

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);

      let importedCheckups = [];
      let importedSettings = [];

      if (Array.isArray(parsed)) {
        importedCheckups = parsed;
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.checkups)) importedCheckups = parsed.checkups;
        if (Array.isArray(parsed.settings)) importedSettings = parsed.settings;
      }

      if (importedCheckups.length === 0 && importedSettings.length === 0) {
        throw new Error('유효한 건강검진 백업 데이터가 없는 파일입니다.');
      }

      if (importedCheckups.length > 0) await db.checkups.bulkPut(importedCheckups);
      if (importedSettings.length > 0) {
        const validSettings = importedSettings.filter(
          (s) => s && typeof s.key === 'string' && s.key !== 'lastBackupAt'
        );
        if (validSettings.length > 0) await db.settings.bulkPut(validSettings);
      }

      await onBackupDone?.();
      setBackupResult({
        type: 'success',
        title: `백업 복원 완료 (검진·체성분 ${importedCheckups.length}건 불러옴)`,
        fileName: file.name,
        path: '기기의 로컬 데이터베이스(IndexedDB)에 정상 복원되었습니다.',
      });
    } catch (err) {
      setBackupResult({
        type: 'error',
        title: '백업 파일 복원 실패',
        path: err?.message || '올바른 health-checkup-backup JSON 파일인지 확인해 주세요.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const canShareFiles =
    typeof navigator !== 'undefined' && typeof navigator.canShare === 'function';
  const refreshIconClass = loadingModels ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5';
  const batchSuccessCount = batchResults.filter((r) => r.status === 'success').length;

  return (
    <div className="space-y-4">
      {/* 1. Gemini API 키 & 모델 설정 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Key className="w-4 h-4 text-blue-600"/> Gemini AI 연결 설정
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowKeyGuideModal(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200"
            >
              <HelpCircle className="w-3.5 h-3.5 text-blue-600"/> 키 발급방법
            </button>
            <button
              type="button"
              onClick={handleOpenApiKeyPage}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100"
            >
              <ExternalLink className="w-3.5 h-3.5"/> 키 발급
            </button>
          </div>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza... 로 시작하는 Gemini API 키 입력"
              className="w-full pl-3 pr-9 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showKey ? <EyeOff className="w-4 h-4"/> : <Eye className="w-4 h-4"/>}
            </button>
          </div>
          <button
            type="button"
            onClick={handleSaveApiKey}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0"
          >
            저장
          </button>
        </div>

        {keySavedMsg && <p className="text-[11px] font-semibold text-emerald-600">{keySavedMsg}</p>}

        <div className="flex items-center gap-2">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500"
          >
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleRefreshModels}
            disabled={loadingModels}
            className="flex items-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={refreshIconClass}/>
            모델 조회
          </button>
        </div>
        {modelMsg && <p className="text-[11px] text-blue-600 font-semibold">{modelMsg}</p>}
      </section>

      {/* 2. 통합 PDF · 사진 업로드 (AI가 종합검진·인바디 자동 분류) */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Upload className="w-4 h-4 text-blue-600"/> 건강검진 · 인바디 결과지 자동 분석
          </h2>
          <span className="text-[11px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
            저장 대상: {activeProfile?.name || '본인'}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg px-3 py-2 leading-relaxed">
          종합 건강검진과 인바디(InBody) 구분 없이 <strong>PDF(최대 10개 동시 선택)</strong> 또는{' '}
          <strong>결과지 사진(PNG·JPG, 최대 10장)</strong>을 올리면 AI가 문서를 자동 분류해 알맞은 탭에 저장합니다.
        </p>

        <label className="block border-2 border-dashed border-slate-200 hover:border-blue-400 rounded-xl p-5 text-center cursor-pointer transition-colors bg-slate-50/50">
          <input
            type="file"
            accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,image/*"
            multiple
            onChange={handleSelectFiles}
            className="hidden"
          />
          <div className="flex items-center justify-center gap-2 mb-1.5">
            <FileText className="w-6 h-6 text-blue-500"/>
            <ImageIcon className="w-6 h-6 text-emerald-500"/>
          </div>
          {selectedFiles.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-extrabold text-slate-900 break-all">
                {hasPdfSelected
                  ? selectedFiles.length === 1
                    ? selectedFiles[0].name
                    : `PDF ${selectedFiles.length}개 선택됨 (일괄 자동 분류·분석)`
                  : `사진 ${selectedFiles.length}장 선택됨`}
              </p>
              <p className="text-[11px] text-slate-500">클릭하여 파일 추가 선택 (최대 10개)</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-slate-700">
                건강검진 · 인바디 PDF(여러 개 동시 선택) 또는 사진 선택
              </p>
              <p className="text-[11px] text-slate-400">
                PC에서는 Ctrl 키로 여러 연도 PDF와 인바디를 한꺼번에 선택할 수 있습니다.
              </p>
            </div>
          )}
        </label>

        {selectedFiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-500 px-0.5">
              <span>선택 목록 ({selectedFiles.length}/10)</span>
              <button
                type="button"
                onClick={() => setSelectedFiles([])}
                className="text-red-500 font-bold hover:underline"
              >
                목록 비우기
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedFiles.map((f, idx) => (
                <span
                  key={`${f.name}_${f.size}_${idx}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                    hasPdfSelected
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  {hasPdfSelected ? (
                    <FileText className="w-3 h-3 shrink-0"/>
                  ) : (
                    <ImageIcon className="w-3 h-3 shrink-0"/>
                  )}
                  <span className="max-w-[160px] truncate">{f.name}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="opacity-70 hover:text-red-600"
                  >
                    <X className="w-3 h-3"/>
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-1">
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={pdfPassword}
              onChange={(e) => setPdfPassword(e.target.value)}
              placeholder="PDF 비밀번호 (선택 · 암호 없는 PDF나 사진에서는 자동 무시됨)"
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-blue-500"
            />
          </div>
          <p className="text-[10px] text-slate-400 px-1">
            ※ 암호가 있는 PDF와 없는 PDF를 섞어 올려도 자동으로 구분해 처리하므로 비번을 매번 지울 필요가 없습니다.
          </p>
        </div>

        <button
          type="button"
          onClick={handleStartParse}
          disabled={isParsing || selectedFiles.length === 0}
          className="w-full py-3 rounded-xl text-xs font-extrabold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 flex items-center justify-center gap-2 transition-colors"
        >
          {isParsing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin"/> AI 자동 분류 · 분석 중...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4"/>
              {isMultiPdf
                ? `AI로 ${selectedFiles.length}개 PDF 일괄 자동 분류·추출하기`
                : 'AI로 결과지 자동 분류·추출하기'}
            </>
          )}
        </button>

        {statusText && (
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs font-semibold text-blue-700 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin shrink-0"/>
            <span>{statusText}</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-semibold text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5"/>
            <span className="break-words">{errorMsg}</span>
          </div>
        )}
      </section>

      {/* 3-A. 다중 PDF 일괄 분석 결과 검수 카드 */}
      {batchResults.length > 0 && (
        <section className="bg-white rounded-2xl p-4 border-2 border-blue-400 shadow-sm space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                다중 PDF 자동 분류·분석 결과 ({batchSuccessCount}/{batchResults.length}건 성공)
              </h3>
              <p className="text-[11px] text-slate-500">
                AI가 자동 분류한 결과를 확인한 뒤 한 번에 로컬 DB에 저장하세요.
              </p>
            </div>
            {!isParsing && (
              <button
                type="button"
                onClick={() => setBatchResults([])}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4"/>
              </button>
            )}
          </div>

          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
            {batchResults.map((item) => (
              <div
                key={item.batchId}
                className={`p-3 rounded-xl border text-xs space-y-2 ${
                  item.status === 'success'
                    ? 'bg-slate-50/70 border-slate-200'
                    : 'bg-red-50/70 border-red-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.status === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0"/>
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0"/>
                    )}
                    <span className="font-extrabold text-slate-900 truncate">{item.fileName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setBatchResults((prev) => prev.filter((r) => r.batchId !== item.batchId))
                    }
                    className="text-slate-400 hover:text-red-500 shrink-0"
                    title="목록에서 제외"
                  >
                    <Trash2 className="w-3.5 h-3.5"/>
                  </button>
                </div>

                {item.status === 'error' ? (
                  <p className="text-[11px] text-red-700 font-semibold">{item.error}</p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          item.checkup.recordType === 'inbody'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        AI 자동 분류:{' '}
                        {item.checkup.recordType === 'inbody'
                          ? '인바디 (월별·체성분 전용)'
                          : '종합 건강검진 (연도별)'}
                      </span>
                      <span className="text-slate-600">
                        수치 <strong>{item.checkup.metrics?.length || 0}개</strong>
                        {item.checkup.recordType !== 'inbody' && (
                          <>
                            {' '}
                            · 영상 <strong>{item.checkup.procedures?.length || 0}건</strong>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        value={item.checkup.meta?.year || ''}
                        onChange={(e) =>
                          updateBatchItem(item.batchId, (prev) => ({
                            ...prev,
                            checkup: {
                              ...prev.checkup,
                              meta: { ...prev.checkup.meta, year: Number(e.target.value) },
                            },
                          }))
                        }
                        className="px-2 py-1 bg-white border border-slate-200 rounded-lg font-bold"
                        placeholder="연도"
                      />
                      <input
                        type="text"
                        value={item.checkup.meta?.date || ''}
                        onChange={(e) =>
                          updateBatchItem(item.batchId, (prev) => ({
                            ...prev,
                            checkup: {
                              ...prev.checkup,
                              meta: { ...prev.checkup.meta, date: e.target.value },
                            },
                          }))
                        }
                        className="px-2 py-1 bg-white border border-slate-200 rounded-lg font-bold"
                        placeholder="YYYY-MM-DD"
                      />
                      <input
                        type="text"
                        value={item.checkup.meta?.hospital || ''}
                        onChange={(e) =>
                          updateBatchItem(item.batchId, (prev) => ({
                            ...prev,
                            checkup: {
                              ...prev.checkup,
                              meta: { ...prev.checkup.meta, hospital: e.target.value },
                            },
                          }))
                        }
                        className="px-2 py-1 bg-white border border-slate-200 rounded-lg font-bold"
                        placeholder="검진기관"
                      />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveBatchToDb}
            disabled={isParsing || batchSuccessCount === 0}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <Save className="w-4 h-4"/> 성공한 {batchSuccessCount}건 모두 로컬 DB에 일괄 저장
          </button>
        </section>
      )}

      {/* 3-B. 단일 PDF / 사진 분석 결과 검수 카드 */}
      {draft && (
        <section className="bg-white rounded-2xl p-4 border-2 border-blue-400 shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <span
                className={`inline-block text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                  draft.recordType === 'inbody'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-blue-600 text-white'
                }`}
              >
                AI 자동 분류:{' '}
                {draft.recordType === 'inbody'
                  ? '인바디 (월별·체성분 탭 전용)'
                  : '종합 건강검진 (연도별 전체 탭)'}
              </span>
              <h3 className="text-sm font-extrabold text-slate-900">
                추출 결과 검수 (모델: {usedModelInfo})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            >
              <X className="w-4 h-4"/>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500">연도</label>
              <input
                type="number"
                value={draft.meta?.year || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, year: Number(e.target.value) },
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500">검사일 (YYYY-MM-DD)</label>
              <input
                type="text"
                value={draft.meta?.date || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, date: e.target.value },
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-500">기관/측정처</label>
              <input
                type="text"
                value={draft.meta?.hospital || ''}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, hospital: e.target.value },
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-700">
              추출된 수치 항목 ({draft.metrics?.length || 0}개)
            </div>
            <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
              {(draft.metrics || []).map((m, idx) => (
                <div
                  key={`${m.code}_${idx}`}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-slate-800">{m.name}</span>{' '}
                    <span className="text-[10px] text-slate-400">[{m.code}]</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-extrabold text-slate-900">
                      {m.displayValue} {m.unit}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                      {m.status}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          metrics: prev.metrics.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-slate-300 hover:text-red-500"
                      title="항목 제외"
                    >
                      <Trash2 className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {draft.recordType !== 'inbody' && (draft.procedures?.length || 0) > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700">
                추출된 내시경·영상 검사 ({draft.procedures.length}건)
              </div>
              <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                {draft.procedures.map((p, idx) => (
                  <div
                    key={`${p.code}_${idx}`}
                    className="px-3 py-2 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-800">
                        {p.name} <span className="text-[10px] text-blue-600">({p.status})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{p.finding}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          procedures: prev.procedures.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-slate-300 hover:text-red-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSaveDraftToDb}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5"
          >
            <Save className="w-4 h-4"/> 로컬 DB에 최종 저장하기
          </button>
        </section>
      )}

      {/* 4. 전체 데이터 백업 · 복원 */}
      <section className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">데이터 백업 · 기기 이동</h2>
            <p className="text-[11px] text-slate-500">
              모든 검진·체성분 기록과 가족 프로필을 1개의 통합 JSON 파일로 보관·복원합니다.
            </p>
          </div>
          {needsBackup && (
            <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">
              미백업 변경사항 있음
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleExportBackup(false)}
            className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5"/> 전체 백업 저장
          </button>

          {canShareFiles && (
            <button
              type="button"
              onClick={() => handleExportBackup(true)}
              className="py-2.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5"/> 카톡·드라이브 공유
            </button>
          )}

          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className={`py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
              canShareFiles ? 'col-span-2 sm:col-span-1' : ''
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5"/> 백업 불러오기
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportBackup}
            className="hidden"
          />
        </div>

        {backupResult && (
          <div
            className={`rounded-xl p-3 text-xs border space-y-1 ${
              backupResult.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-1.5 font-extrabold">
              {backupResult.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0"/>
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0"/>
              )}
              <span>{backupResult.title}</span>
            </div>
            {backupResult.fileName && (
              <div className="text-[11px] font-semibold">
                파일명:{' '}
                <code className="bg-white/80 px-1.5 py-0.5 rounded">{backupResult.fileName}</code>
              </div>
            )}
            <div className="text-[11px] opacity-90 leading-relaxed">
              저장 위치: <strong>{backupResult.path}</strong>
            </div>
          </div>
        )}
      </section>

      {/* 5. 버전 및 제작자 표시 */}
      <footer className="pt-2 pb-4 text-center space-y-0.5 select-none">
        <div className="text-xs font-extrabold text-slate-500 tracking-wide">
          {APP_VERSION}{' '}
          <span className="font-normal text-slate-400">({VERSION_UPDATED_AT})</span>
        </div>
        <div className="text-[11px] font-semibold text-slate-400">{APP_CREATOR}</div>
      </footer>

      {/* Gemini API 키 발급 방법 안내 모달 */}
      {showKeyGuideModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center p-3"
          onClick={() => setShowKeyGuideModal(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-blue-600"/> Gemini API 키 발급 방법 (무료)
              </h3>
              <button
                type="button"
                onClick={() => setShowKeyGuideModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4"/>
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs text-slate-700">
              <div className="space-y-2">
                <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    1
                  </span>
                  <div>
                    <p className="font-bold text-slate-900">Google AI Studio 접속 및 로그인</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      우측 <strong>[키 발급]</strong> 버튼을 눌러 Google 계정으로 로그인합니다.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    2
                  </span>
                  <div>
                    <p className="font-bold text-slate-900">API 키 만들기 (Create API key)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      화면의 <strong>Create API key</strong> 버튼을 누르고 프로젝트를 선택(또는 새로 생성)합니다.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 bg-slate-50 p-2.5 rounded-xl">
                  <span className="w-5 h-5 rounded-full bg-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 text-[11px]">
                    3
                  </span>
                  <div>
                    <p className="font-bold text-slate-900">키 복사 후 이 앱에 붙여넣기</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      생성된 <strong>AIza...</strong> 문자열을 복사해 입력창에 넣고 <strong>[저장]</strong>을 누르면 끝납니다.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-2.5 text-[11px] text-blue-800 leading-relaxed">
                <strong>안심 안내:</strong> 입력한 API 키와 검진 파일은 외부 서버에 저장되지 않고 오직 본인의 기기 내부와 Google AI 분석 통신에만 사용됩니다.
              </div>
            </div>

            <div className="p-3 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={() => setShowKeyGuideModal(false)}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowKeyGuideModal(false);
                  handleOpenApiKeyPage();
                }}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5"/> 발급 페이지 바로 열기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}