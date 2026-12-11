import fs from 'node:fs';

// 1. src/services/geminiParser.js: PDF 암호 유무 자동 감지(checkPdfEncrypted) 추가
const parserPath = 'src/services/geminiParser.js';
let parserSrc = fs.readFileSync(parserPath, 'utf8').replace(/\r\n/g, '\n');
let parserPatched = false;

const helperFn = `async function checkPdfEncrypted(file) {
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
  const decryptAnchor = 'async function decryptPdfToParts(';
  const idx = parserSrc.indexOf(decryptAnchor);
  if (idx !== -1) {
    parserSrc = parserSrc.slice(0, idx) + helperFn + parserSrc.slice(idx);
  }
}

const parseFnIdx = parserSrc.indexOf('export async function parseCheckupPdf(');
if (parseFnIdx !== -1) {
  const branchStart = parserSrc.indexOf('  if (isPdfFile(firstFile)) {', parseFnIdx);
  const branchEnd = parserSrc.indexOf('  } else {', branchStart);
  if (branchStart !== -1 && branchEnd !== -1) {
    const nextBranch = `  if (isPdfFile(firstFile)) {
    onStatus?.('[v3.0] PDF 암호 설정 여부 확인 중...');
    const encrypted = await checkPdfEncrypted(firstFile);

    if (encrypted) {
      if (!password || !password.trim()) {
        throw new Error('암호가 걸린 PDF입니다. 비밀번호(예: 생년월일 6자리)를 입력한 뒤 다시 시도해 주세요.');
      }
      contentParts = await decryptPdfToParts(firstFile, password, onStatus);
    } else {
      onStatus?.('[v3.0] 암호 없는 PDF 확인 · 원본 고속 분석 중...');
      const base64Data = await fileToBase64(firstFile);
      contentParts = [{ inlineData: { mimeType: 'application/pdf', data: base64Data } }];
    }
`;
    parserSrc = parserSrc.slice(0, branchStart) + nextBranch + parserSrc.slice(branchEnd);
    parserPatched = true;
  }
}

fs.writeFileSync(parserPath, parserSrc, 'utf8');

// 2. src/components/PdfUploader.jsx: 비밀번호 입력란 상시 표시 및 입력값 유지
const uploaderPath = 'src/components/PdfUploader.jsx';
let uploaderSrc = fs.readFileSync(uploaderPath, 'utf8').replace(/\r\n/g, '\n');
let uploaderPatched = false;

// 저장·파일 변경 시 비밀번호 초기화 제거
uploaderSrc = uploaderSrc.replace(/^\s*setPdfPassword\(''\);\n/gm, '');
// 아이콘 className 따옴표 보정
uploaderSrc = uploaderSrc.replace('className="{refreshIconClass}"', 'className={refreshIconClass}');

const pwStart = uploaderSrc.indexOf('        {hasPdfSelected && (');
const btnAnchor = uploaderSrc.indexOf('        <button\n          type="button"\n          onClick={handleStartParse}');

if (pwStart !== -1 && btnAnchor > pwStart) {
  const alwaysVisiblePw = `        <div className="space-y-1">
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

`;
  uploaderSrc = uploaderSrc.slice(0, pwStart) + alwaysVisiblePw + uploaderSrc.slice(btnAnchor);
  uploaderPatched = true;
}

fs.writeFileSync(uploaderPath, uploaderSrc, 'utf8');
console.log('패치 완료:', { parserPatched, uploaderPatched });