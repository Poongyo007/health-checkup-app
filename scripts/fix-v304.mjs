import fs from 'node:fs';

// 1. src/services/geminiParser.js: 깨진 parseCheckupPdf 블록 완전 복구 + PDF 암호 자동 감지
const parserPath = 'src/services/geminiParser.js';
let parserSrc = fs.readFileSync(parserPath, 'utf8').replace(/\r\n/g, '\n');

const checkEncryptedFn = `async function checkPdfEncrypted(file) {
  const arrayBuffer = await file.arrayBuffer();
  let testDoc = null;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer.slice(0)),
    });
    testDoc = await loadingTask.promise;
    return false;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      return true;
    }
    return false;
  } finally {
    try {
      if (testDoc && typeof testDoc.destroy === 'function') {
        await testDoc.destroy();
      }
    } catch {
      // 무시
    }
  }
}

`;

if (!parserSrc.includes('async function checkPdfEncrypted(')) {
  const decryptIdx = parserSrc.indexOf('async function decryptPdfToParts(');
  if (decryptIdx !== -1) {
    parserSrc = parserSrc.slice(0, decryptIdx) + checkEncryptedFn + parserSrc.slice(decryptIdx);
  }
}

const cleanParseFn = `export async function parseCheckupPdf({
  file,
  files = [],
  password = '',
  apiKey,
  model = 'gemini-3.5-flash-lite',
  fallbackModels = [],
  existingCheckups = [],
  onStatus,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Gemini API 키를 먼저 입력하고 저장해 주세요.');
  }

  const fileList = Array.isArray(files) && files.length > 0 ? files : file ? [file] : [];
  if (fileList.length === 0) {
    throw new Error('분석할 PDF 또는 사진 파일을 먼저 선택해 주세요.');
  }

  const firstFile = fileList[0];
  let contentParts = [];

  if (isPdfFile(firstFile)) {
    onStatus?.('[자동분석] PDF 암호 설정 여부 확인 중...');
    const encrypted = await checkPdfEncrypted(firstFile);

    if (encrypted) {
      if (!password || !password.trim()) {
        throw new Error(
          '암호가 걸린 PDF입니다. 비밀번호(예: 생년월일 6자리)를 입력한 뒤 다시 시도해 주세요.'
        );
      }
      contentParts = await decryptPdfToParts(firstFile, password, onStatus);
    } else {
      onStatus?.('[자동분석] 암호 없는 PDF 확인 · 원본 고속 분석 중...');
      const base64Data = await fileToBase64(firstFile);
      contentParts = [{ inlineData: { mimeType: 'application/pdf', data: base64Data } }];
    }
  } else {
    const imageFiles = fileList.slice(0, 10);
    for (let i = 0; i < imageFiles.length; i += 1) {
      onStatus?.(\`[자동분석] 사진 고화질 변환 중 (\${i + 1}/\${imageFiles.length})...\`);
      const parts = await convertImageFileToPart(imageFiles[i], i, imageFiles.length);
      contentParts.push(...parts);
    }
  }

  const { metricsText, procsText } = buildExistingContext(existingCheckups);
  const prompt = buildUnifiedPrompt(metricsText, procsText);

  const { parsed, usedModel } = await runGeminiJsonWithFallback({
    apiKey,
    model,
    fallbackModels,
    parts: [...contentParts, { text: prompt }],
    onStatus,
    startStatus: \`[자동분석] \${model} 모델로 문서 자동 분류 및 수치 추출 중...\`,
  });

  return {
    checkup: normalizeCheckupData(parsed),
    usedModel,
  };
}

`;

const pStart = parserSrc.indexOf('export async function parseCheckupPdf(');
const pEnd = parserSrc.indexOf('export async function generateAiHealthCoaching(');
let parserFixed = false;

if (pStart !== -1 && pEnd > pStart) {
  parserSrc = parserSrc.slice(0, pStart) + cleanParseFn + parserSrc.slice(pEnd);
  fs.writeFileSync(parserPath, parserSrc, 'utf8');
  parserFixed = true;
}

// 2. src/components/PdfUploader.jsx: 폴더 지정 저장 시 '선택한폴더명\파일명' 표시
const uploaderPath = 'src/components/PdfUploader.jsx';
let uploaderSrc = fs.readFileSync(uploaderPath, 'utf8').replace(/\r\n/g, '\n');

const cleanExportFn = `  const handleExportBackup = async (preferShare = false) => {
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
            text: \`건강검진·체성분 기록 \${count}건이 담긴 통합 백업 파일입니다.\`,
            files: [file],
          });
          await onBackupDone?.();
          setBackupResult({
            type: 'success',
            title: \`통합 백업 파일 공유 완료 (기록 \${count}건 포함)\`,
            fileName,
            path: '방금 선택한 앱(카카오톡 나에게 보내기 · 구글 드라이브 · 내 파일 등)',
          });
          return;
        } catch (shareErr) {
          if (shareErr?.name === 'AbortError') return;
        }
      }

      // PC 크롬·엣지: 디렉터리 선택 API로 선택한 폴더명 + 파일명까지 표시
      if (!preferShare && !isMobile && typeof window.showDirectoryPicker === 'function') {
        try {
          const dirHandle = await window.showDirectoryPicker({
            id: 'health-checkup-backup-dir',
            mode: 'readwrite',
          });
          const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(blob);
          await writable.close();
          await onBackupDone?.();
          setBackupResult({
            type: 'success',
            title: \`통합 백업 파일 저장 완료 (기록 \${count}건 포함)\`,
            fileName,
            path: \`...\\\\\${dirHandle.name}\\\\\${fileName} (웹 브라우저 보안상 상위 드라이브 전체 경로는 미제공)\`,
          });
          return;
        } catch (dirErr) {
          if (dirErr?.name === 'AbortError') return;
          // 디렉터리 선택 미지원·제한 오류 시 일반 파일 저장 창으로 폴백
        }
      }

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
            title: \`통합 백업 파일 저장 완료 (기록 \${count}건 포함)\`,
            fileName: savedName,
            path: \`지정 폴더\\\\\${savedName} (브라우저 보안상 파일 저장창의 상위 경로 조회 불가)\`,
          });
          return;
        } catch (pickerErr) {
          if (pickerErr?.name === 'AbortError') return;
        }
      }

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
        title: \`통합 백업 파일 다운로드 완료 (기록 \${count}건 포함)\`,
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

`;

const uStart = uploaderSrc.indexOf('  const handleExportBackup = async (preferShare = false) => {');
const uEnd = uploaderSrc.indexOf('  const handleImportBackup = async (e) => {');
let uploaderFixed = false;

if (uStart !== -1 && uEnd > uStart) {
  uploaderSrc = uploaderSrc.slice(0, uStart) + cleanExportFn + uploaderSrc.slice(uEnd);
  fs.writeFileSync(uploaderPath, uploaderSrc, 'utf8');
  uploaderFixed = true;
}

// 3. v3.04 버전 자동 업데이트 (src/constants/appInfo.js + package.json)
const nextVer = 'v3.04';
const today = '2026-12-11';
fs.writeFileSync(
  'src/constants/appInfo.js',
  `export const APP_VERSION = '${nextVer}';\nexport const APP_CREATOR = 'Made by Jay';\nexport const VERSION_UPDATED_AT = '${today}';\n`,
  'utf8'
);

const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.version = '3.0.4';
fs.writeFileSync('package.json', `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log('적용 결과:', { parserFixed, uploaderFixed, version: nextVer });