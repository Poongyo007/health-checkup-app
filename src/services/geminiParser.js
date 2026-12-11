import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const RETRY_DELAYS_MS = [3000, 6000, 12000];
const EXCLUDED_MODEL_KEYWORDS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'aqa',
  'audio',
  'image-generation',
  'robotics',
  'computer-use',
  'bisheng',
  'gemini-2.5',
  'gemini-4-argon',
];

const BODY_ONLY_CODES = new Set([
  'HEIGHT',
  'WEIGHT',
  'SKELETAL_MUSCLE',
  'SMM',
  'SOFT_LEAN_MASS',
  'BODY_FAT_MASS',
  'BFM',
  'BODY_FAT_PERCENT',
  'PBF',
  'BMI',
  'WAIST',
  'WHR',
  'VISCERAL_FAT',
  'VISCERAL_FAT_LEVEL',
  'BMR',
  'TBW',
  'PROTEIN',
  'MINERAL',
  'FFM',
  'ECW_RATIO',
  'INBODY_SCORE',
]);

const CLINICAL_CODES = new Set([
  'FBS',
  'GLUCOSE',
  'FASTING_GLUCOSE',
  'HBA1C',
  'LDL',
  'HDL',
  'TC',
  'TOTAL_CHOLESTEROL',
  'TG',
  'TRIGLYCERIDE',
  'AST',
  'ALT',
  'GGT',
  'GTP',
  'HB',
  'HEMOGLOBIN',
  'WBC',
  'RBC',
  'PLT',
  'BP',
  'SBP',
  'DBP',
  'EGFR',
  'CREATININE',
  'TSH',
  'FT4',
  'URIC_ACID',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('파일을 읽는 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

function isPdfFile(file) {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  return type === 'application/pdf' || name.endsWith('.pdf');
}

function convertImageFileToPart(file, index, total) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const maxSide = 2200;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        canvas.width = 0;
        canvas.height = 0;
        URL.revokeObjectURL(objectUrl);

        resolve([
          {
            text: `[첨부 결과지 사진 ${index + 1}/${total}: ${file.name} - 문서 종류(종합검진/인바디), 측정 날짜, 모든 수치 정확 판독]`,
          },
          { inlineData: { mimeType: 'image/jpeg', data: base64 } },
        ]);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = async () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const base64 = await fileToBase64(file);
        resolve([
          { text: `[첨부 결과지 이미지 ${index + 1}/${total}: ${file.name}]` },
          { inlineData: { mimeType: file.type || 'image/jpeg', data: base64 } },
        ]);
      } catch (err) {
        reject(err);
      }
    };

    img.src = objectUrl;
  });
}

async function checkPdfEncrypted(file) {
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

async function decryptPdfToParts(file, password, onStatus) {
  onStatus?.('[v3.0] PDF 비밀번호 확인 및 암호 해제 중...');
  const arrayBuffer = await file.arrayBuffer();

  let pdfDoc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: arrayBuffer,
      password: password.trim(),
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    if (err?.name === 'PasswordException') {
      throw new Error('PDF 비밀번호가 일치하지 않습니다. 비밀번호를 다시 확인해 주세요.');
    }
    throw new Error(`PDF 열기 실패: ${err?.message || '지원하지 않는 형식입니다.'}`);
  }

  const totalPages = pdfDoc.numPages;
  const maxPages = Math.min(totalPages, 40);
  const pageTexts = [];
  const imageParts = [];
  let renderedImageCount = 0;

  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    onStatus?.(`[v3.0] 페이지 분석 중 (${pageNum}/${maxPages})...`);
    let page;
    let text = '';

    try {
      page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      text = (textContent?.items || [])
        .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      if (text) pageTexts.push(`[${pageNum}페이지]\n${text}`);
    } catch {
      // 이미지 변환으로 폴백
    }

    const isImageHeavy = text.length < 180;
    const isShortScan = totalPages <= 3 && isImageHeavy;
    const isBodyCompPage =
      isShortScan ||
      /골격근|체성분|인바디|inbody|selvas|accuniq|체지방률|내장지방|기초대사|비만\s*분석|복부비만/i.test(
        text
      );

    if (page && (isBodyCompPage || (isImageHeavy && renderedImageCount < 20))) {
      onStatus?.(
        `[v3.0] ${pageNum}페이지 ${isBodyCompPage ? '체성분 초고화질' : '정밀'} 이미지 변환 중 (${renderedImageCount + 1}장)...`
      );
      try {
        const renderScale = isBodyCompPage ? 2.2 : 1.6;
        const jpegQuality = isBodyCompPage ? 0.92 : 0.85;
        const viewport = page.getViewport({ scale: renderScale });

        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;

        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

        imageParts.push({
          text: isBodyCompPage
            ? `[첨부 고화질 체성분 결과지: ${pageNum}페이지 - 측정 날짜, 골격근량, 복부지방률(WHR)과 허리둘레(cm) 구분 판독]`
            : `[첨부 이미지: ${pageNum}페이지]`,
        });
        imageParts.push({ inlineData: { mimeType: 'image/jpeg', data: base64 } });
        renderedImageCount += 1;

        canvas.width = 0;
        canvas.height = 0;
      } catch {
        // 개별 페이지 실패 시 계속 진행
      }
    }
  }

  try {
    if (typeof pdfDoc?.destroy === 'function') await pdfDoc.destroy();
  } catch {
    // 무시
  }

  const resultParts = [];
  if (pageTexts.length > 0) {
    resultParts.push({
      text: `[암호 해제된 PDF 추출 텍스트 (총 ${maxPages}쪽)]\n\n${pageTexts.join('\n\n')}`,
    });
  }
  resultParts.push(...imageParts);

  if (resultParts.length === 0) {
    throw new Error('암호 해제된 PDF에서 읽을 수 있는 텍스트나 이미지를 찾지 못했습니다.');
  }
  return resultParts;
}

export async function fetchAvailableModels(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('먼저 Gemini API 키를 입력해 주세요.');

  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`모델 목록 조회 실패 (HTTP ${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = await res.json();
  const rawModels = Array.isArray(data?.models) ? data.models : [];

  const filtered = rawModels
    .filter((m) => {
      const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
      if (!methods.includes('generateContent')) return false;
      const id = String(m.name || '').replace(/^models\//, '').toLowerCase();
      if (!id.includes('gemini')) return false;
      if (EXCLUDED_MODEL_KEYWORDS.some((kw) => id.includes(kw))) return false;
      return true;
    })
    .map((m) => {
      const id = String(m.name || '').replace(/^models\//, '');
      return { id, label: m.displayName ? `${m.displayName} (${id})` : id };
    })
    .sort((a, b) => {
      const score = (id) => {
        let s = 0;
        const verMatch = id.match(/gemini-(\d+(?:\.\d+)?)/i);
        if (verMatch) s += parseFloat(verMatch[1]) * 100;
        if (id.includes('flash')) s += 20;
        if (id.includes('lite')) s += 5;
        if (id.includes('latest')) s += 15;
        if (id.includes('exp') || id.includes('preview')) s -= 10;
        return s;
      };
      return score(b.id) - score(a.id);
    });

  if (filtered.length === 0) {
    throw new Error('사용 가능한 Gemini 생성 모델을 찾지 못했습니다.');
  }
  return filtered;
}

function isRetryableError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('500') ||
    msg.includes('internal') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  );
}

function isFallbackTriggerError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    isRetryableError(err) ||
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('no longer available')
  );
}

function buildExistingContext(existingCheckups = []) {
  const metricMap = new Map();
  const procMap = new Map();

  for (const c of existingCheckups) {
    for (const m of c.metrics || []) {
      if (m.code && !metricMap.has(m.code)) {
        if (m.code === 'SKELETAL_MUSCLE') {
          metricMap.set(m.code, 'SKELETAL_MUSCLE: 골격근량 (골격근/지방분석 2번째 표, 신체계측)');
        } else if (m.code === 'WAIST') {
          metricMap.set(m.code, 'WAIST: 허리둘레 (cm, 50~140 범위 - 복부지방률 WHR과 구분)');
        } else {
          metricMap.set(m.code, `${m.code}: ${m.name} (${m.category || '기타'})`);
        }
      }
    }
    for (const p of c.procedures || []) {
      if (p.code && !procMap.has(p.code)) {
        procMap.set(p.code, `${p.code}: ${p.name} (${p.category || '영상'})`);
      }
    }
  }

  return {
    metricsText: Array.from(metricMap.values()).join('\n') || '(아직 저장된 항목 없음)',
    procsText: Array.from(procMap.values()).join('\n') || '(아직 저장된 항목 없음)',
  };
}

function toNumberOrNull(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);
  }
  return null;
}

function normalizeCheckupData(raw) {
  const meta = raw?.meta || {};
  const rawDate = String(meta.date || '').trim();
  const ymdMatch = rawDate.match(/((?:19|20)\d{2})[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?/);
  const yearMatch = rawDate.match(/(19|20)\d{2}/);

  const now = new Date();
  const year =
    Number(meta.year) ||
    (ymdMatch ? Number(ymdMatch[1]) : yearMatch ? Number(yearMatch[0]) : now.getFullYear());

  const rawMetrics = Array.isArray(raw?.metrics)
    ? raw.metrics
        .filter((m) => m && (m.name || m.rawName))
        .map((m, idx) => {
          const displayValue = String(m.displayValue ?? m.numericValue ?? '-').trim();
          const numericValue = toNumberOrNull(m.numericValue ?? displayValue);
          return {
            category: String(m.category || '기타').trim(),
            code: String(m.code || `METRIC_${idx + 1}`).trim().toUpperCase(),
            name: String(m.name || m.rawName).trim(),
            rawName: String(m.rawName || m.name).trim(),
            displayValue,
            numericValue,
            unit: String(m.unit || '').trim(),
            refText: String(m.refText || '').trim(),
            refMin: toNumberOrNull(m.refMin),
            refMax: toNumberOrNull(m.refMax),
            status: String(m.status || '정상').trim(),
          };
        })
    : [];

  const weightItem = rawMetrics.find(
    (m) => m.code === 'WEIGHT' || m.name === '체중' || m.rawName === '체중'
  );
  const weightVal = weightItem?.numericValue ?? null;

  const metrics = rawMetrics.map((m) => {
    const codeUpper = m.code.toUpperCase();
    const rawLower = m.rawName.toLowerCase();
    const nameLower = m.name.toLowerCase();

    // 안전장치 1: 복부지방률(WHR, 0.5~2.0)이 허리둘레(WAIST, cm)로 오분류되는 오류 차단
    const looksLikeWaist =
      codeUpper === 'WAIST' ||
      nameLower.includes('허리둘레') ||
      nameLower.includes('복부둘레') ||
      rawLower.includes('waist');
    const looksLikeWhr =
      nameLower.includes('지방률') ||
      rawLower.includes('지방률') ||
      rawLower.includes('ratio') ||
      rawLower.includes('whr') ||
      (typeof m.numericValue === 'number' && m.numericValue > 0 && m.numericValue < 30);

    if (looksLikeWaist && looksLikeWhr) {
      return { ...m, code: 'WHR', name: '복부지방률(WHR)', unit: '' };
    }

    // 안전장치 2: 1번째 표 근육량(연조직, 체중 60% 초과)이 골격근량에 들어가는 오류 차단
    const isSmmCode = codeUpper === 'SKELETAL_MUSCLE' || codeUpper === 'SMM';
    const isExactSoftLeanRaw = !rawLower.includes('골격') && rawLower.includes('근육량');
    const exceedsSmmPhysiology =
      weightVal !== null &&
      typeof m.numericValue === 'number' &&
      m.numericValue > weightVal * 0.6;

    if ((isSmmCode || nameLower.includes('골격근')) && (isExactSoftLeanRaw || exceedsSmmPhysiology)) {
      return { ...m, code: 'SOFT_LEAN_MASS', name: '근육량(연조직)' };
    }

    if (
      (rawLower.includes('골격근') || nameLower.includes('골격근')) &&
      !nameLower.includes('조절') &&
      !nameLower.includes('부위') &&
      !exceedsSmmPhysiology
    ) {
      return { ...m, code: 'SKELETAL_MUSCLE', name: '골격근량' };
    }

    return m;
  });

  const procedures = Array.isArray(raw?.procedures)
    ? raw.procedures
        .filter((p) => p && p.name)
        .map((p, idx) => {
          const intervalYears = Math.max(1, Math.min(10, Number(p.intervalYears) || 1));
          const nextDueYear = Number(p.nextDueYear) || year + intervalYears;
          return {
            category: String(p.category || '영상').trim(),
            code: String(p.code || `PROC_${idx + 1}`).trim().toUpperCase(),
            name: String(p.name).trim(),
            finding: String(p.finding || '특이 소견 없음').trim(),
            recommendation: String(p.recommendation || '').trim(),
            status: String(p.status || '정상').trim(),
            intervalYears,
            nextDueYear,
          };
        })
    : [];

  // AI docType 판정 + 임상 수치 유무 교차 검증으로 종합검진 vs 인바디 자동 분류
  const hasClinicalMetric = metrics.some(
    (m) =>
      CLINICAL_CODES.has(m.code) ||
      ['혈당', '지질', '간기능', '신장', '혈액', '갑상선', '종양표지자', '요검사', '혈압'].includes(
        m.category
      )
  );
  const bodyMetricCount = metrics.filter(
    (m) => BODY_ONLY_CODES.has(m.code) || m.category === '신체계측'
  ).length;
  const hasInbodyKey = metrics.some((m) =>
    ['SKELETAL_MUSCLE', 'BODY_FAT_MASS', 'BODY_FAT_PERCENT', 'VISCERAL_FAT', 'WHR'].includes(
      m.code
    )
  );
  const aiSaidInbody = String(raw?.docType || '').trim().toLowerCase() === 'inbody';
  const heuristicInbody =
    procedures.length === 0 &&
    !hasClinicalMetric &&
    metrics.length >= 3 &&
    hasInbodyKey &&
    bodyMetricCount / metrics.length >= 0.7;

  const effectiveType =
    !hasClinicalMetric && procedures.length === 0 && (aiSaidInbody || heuristicInbody)
      ? 'inbody'
      : 'checkup';

  let date;
  if (ymdMatch) {
    const mm = String(ymdMatch[2]).padStart(2, '0');
    const dd = String(ymdMatch[3] || '01').padStart(2, '0');
    date = `${ymdMatch[1]}-${mm}-${dd}`;
  } else {
    const fallbackMonth =
      effectiveType === 'inbody' ? String(now.getMonth() + 1).padStart(2, '0') : '01';
    const fallbackDay =
      effectiveType === 'inbody' ? String(now.getDate()).padStart(2, '0') : '01';
    date = `${year}-${fallbackMonth}-${fallbackDay}`;
  }

  return {
    id:
      effectiveType === 'inbody'
        ? `inbody_${date.replace(/-/g, '_')}`
        : `checkup_${year}_${date.replace(/-/g, '_')}`,
    recordType: effectiveType,
    meta: {
      year,
      date,
      hospital: String(
        meta.hospital || (effectiveType === 'inbody' ? '인바디 측정' : '검진기관 미상')
      ).trim(),
      summary: String(meta.summary || '').trim(),
    },
    metrics,
    procedures: effectiveType === 'inbody' ? [] : procedures,
  };
}

function safeParseJson(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('AI가 반환한 JSON 파싱에 실패했습니다. 다른 모델로 변경해 다시 시도해 주세요.');
  }
}

function buildUnifiedPrompt(metricsText, procsText) {
  return `
당신은 대한민국 건강검진 결과지 및 인바디(InBody·SELVAS·ACCUNIQ) 체성분 분석지 전문 의료 데이터 구조화 AI입니다.
첨부된 문서(PDF 또는 사진)의 모든 페이지를 분석해 **문서 종류(docType)를 자동 판별**하고 모든 수치를 누락 없이 아래 JSON 구조로 추출하세요.

[1. 문서 자동 분류 규칙 (docType — 필수)]
- "inbody": 인바디(InBody), 셀바스(SELVAS), 아큐닉(ACCUNIQ) 등 **체성분 분석표만 단독으로 있는 문서/사진** (혈액·소변·혈압·내시경·영상 검사 없음). 이 경우 상단 측정 날짜("YYYY-MM-DD")를 반드시 정확히 추출하고 procedures는 빈 배열 []로 반환하세요.
- "checkup": 혈액검사, 소변검사, 혈압, 시력, 내시경, 초음파, X-ray 등이 포함된 일반/종합 건강검진 결과지 (내부에 체성분 페이지가 함께 들어 있어도 종합검진이면 반드시 "checkup").

[2. 체성분/인바디 초정밀 판독 규칙 (혼동 절대 금지)]
- [1번째 표: 체성분 분석] '근육량'(보통 체중의 65~80%) -> code="SOFT_LEAN_MASS", name="근육량(연조직)". 절대 SKELETAL_MUSCLE로 넣지 마세요.
- [2번째 표: 골격근·지방분석] '골격근량'(보통 체중의 35~50%, 막대 우측 끝 실측 kg) -> code="SKELETAL_MUSCLE", name="골격근량", unit="kg".
- '복부지방률(WHR, Waist-Hip Ratio, 보통 0.70~1.20)' -> **절대 WAIST(허리둘레)로 넣지 말고** code="WHR", name="복부지방률(WHR)", unit=""으로 분리!
- '허리둘레/복부둘레(cm, 보통 55~130cm)' -> 실제 cm 단위 둘레일 때만 code="WAIST", name="허리둘레", unit="cm".
- 체지방량(kg) -> BODY_FAT_MASS, 체지방률(%) -> BODY_FAT_PERCENT, 내장지방레벨(1~20) -> VISCERAL_FAT, 기초대사량(kcal) -> BMR, 신장(cm) -> HEIGHT, 체중(kg) -> WEIGHT, BMI -> BMI.

[3. 전수 추출 및 기존 코드 재사용]
- 종합검진인 경우 신체계측, 혈압, 혈액(빈혈·혈당·당화혈색소·지질·간·신장·갑상선·종양표지자 등), 소변, 폐기능, 심전도 등 모든 수치를 metrics에 넣고, 내시경·초음파·X-ray·CT·MRI 등 영상 소견은 procedures에 넣으세요.
- 기존 DB 항목과 동일한 검사라면 반드시 아래 기존 code와 표준 name을 그대로 사용하세요.
  - 기존 수치 항목(metrics):
${metricsText}
  - 기존 영상·내시경(procedures):
${procsText}

[4. 판정 및 주기 규칙]
- status: "정상", "주의", "경계", "추적관찰", "이상", "질환의심" 중 선택. 단, 근육량(연조직)·골격근량·제지방량·기초대사량·HDL·eGFR의 상한 초과는 반드시 "정상" 표기.
- 차기 검진 주기: 의사 권고 최우선, 없으면 위내시경(2년), 대장내시경(용종 3년/미발견 5년), 상복부초음파(1년), 저선량 흉부 CT(2년), 기타(1년).

[반환 JSON 형식 (마크다운 코드블록 없이 순수 JSON만 반환)]
{
  "docType": "checkup",
  "meta": {
    "year": 2026,
    "date": "YYYY-MM-DD",
    "hospital": "병원명 또는 인바디 측정처",
    "summary": "종합 판정 및 주요 요약"
  },
  "metrics": [
    {
      "category": "카테고리(신체계측/혈압/혈당/지질/간기능/신장/혈액/갑상선/종양표지자/요검사/기타)",
      "code": "영문_표준_코드",
      "name": "표준 항목명",
      "rawName": "문서 원문 항목명",
      "displayValue": "원문 결과값",
      "numericValue": 36.0,
      "unit": "단위",
      "refText": "정상 참고치",
      "refMin": 70,
      "refMax": 99,
      "status": "정상"
    }
  ],
  "procedures": [
    {
      "category": "내시경/초음파/CT/MRI/X-ray/심전도/기타",
      "code": "영문_표준_코드",
      "name": "검사명",
      "finding": "검사 소견 요약",
      "recommendation": "의사 권고 사항",
      "status": "정상",
      "intervalYears": 2,
      "nextDueYear": 2028
    }
  ]
}
`;
}

async function runGeminiJsonWithFallback({
  apiKey,
  model,
  fallbackModels = [],
  parts,
  onStatus,
  startStatus,
}) {
  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const candidateModels = Array.from(
    new Set([model, ...fallbackModels].map((m) => String(m || '').trim()).filter(Boolean))
  ).slice(0, 6);

  let lastError = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx += 1) {
    const activeModel = candidateModels[mIdx];
    const maxRetries = mIdx === 0 ? RETRY_DELAYS_MS.length : 1;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        if (mIdx === 0 && attempt === 0) {
          onStatus?.(startStatus || `[v3.0] ${activeModel} 모델로 자동 분류·분석 중...`);
        } else if (mIdx > 0 && attempt === 0) {
          onStatus?.(`[v3.0] 서버 혼잡으로 대체 모델(${activeModel})로 자동 전환 중...`);
        } else {
          onStatus?.(`[v3.0] ${activeModel} 재시도 중 (${attempt}/${maxRetries})...`);
        }

        const response = await ai.models.generateContent({
          model: activeModel,
          contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        });

        const rawText = typeof response.text === 'function' ? response.text() : response.text;
        if (!rawText) throw new Error('AI 응답이 비어 있습니다. 잠시 후 다시 시도해 주세요.');

        return { parsed: safeParseJson(rawText), usedModel: activeModel };
      } catch (err) {
        lastError = err;

        const suggestedMatch = String(err?.message || '').match(/use models\/([a-z0-9._-]+)/i);
        if (
          suggestedMatch?.[1] &&
          candidateModels.length < 8 &&
          !candidateModels.includes(suggestedMatch[1])
        ) {
          candidateModels.splice(mIdx + 1, 0, suggestedMatch[1]);
        }

        if (isRetryableError(err) && attempt < maxRetries) {
          const waitMs = RETRY_DELAYS_MS[attempt] || 6000;
          onStatus?.(
            `[v3.0] ${activeModel} 서버 혼잡(503/429) · ${waitMs / 1000}초 후 자동 재시도 (${attempt + 1}/${maxRetries})...`
          );
          await sleep(waitMs);
          continue;
        }

        if (isFallbackTriggerError(err) && mIdx < candidateModels.length - 1) {
          break;
        }

        throw err;
      }
    }
  }

  throw lastError || new Error('AI 요청 처리에 실패했습니다.');
}

export async function parseCheckupPdf({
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
      onStatus?.(`[자동분석] 사진 고화질 변환 중 (${i + 1}/${imageFiles.length})...`);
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
    startStatus: `[자동분석] ${model} 모델로 문서 자동 분류 및 수치 추출 중...`,
  });

  return {
    checkup: normalizeCheckupData(parsed),
    usedModel,
  };
}

export async function generateAiHealthCoaching({
  checkups = [],
  activeProfile = {},
  apiKey,
  model = 'gemini-3.5-flash-lite',
  fallbackModels = [],
  onStatus,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('먼저 [PDF추가] 탭에서 Gemini API 키를 입력하고 저장해 주세요.');
  }
  if (!Array.isArray(checkups) || checkups.length === 0) {
    throw new Error('분석할 건강검진 기록이 없습니다.');
  }

  const sorted = [...checkups]
    .sort((a, b) => (a.meta?.year || 0) - (b.meta?.year || 0))
    .slice(-6);

  const compactRecords = sorted.map((c) => ({
    year: c.meta?.year,
    date: c.meta?.date,
    hospital: c.meta?.hospital,
    summary: c.meta?.summary || '',
    metrics: (c.metrics || []).map((m) => ({
      name: m.name,
      value: `${m.displayValue}${m.unit ? ` ${m.unit}` : ''}`,
      ref: m.refText || '',
      status: m.status || '정상',
    })),
    procedures: (c.procedures || []).map((p) => ({
      name: p.name,
      status: p.status || '정상',
      finding: p.finding || '',
      recommendation: p.recommendation || '',
    })),
  }));

  const currentYear = new Date().getFullYear();
  const age = activeProfile?.birthYear ? currentYear - Number(activeProfile.birthYear) : '미입력';
  const genderText = activeProfile?.gender === 'female' ? '여성' : '남성';

  const coachingPrompt = `
당신은 대한민국 가정의학과 전문의 수준의 건강검진 다개년 추세 분석 코치입니다.
아래 사용자의 다개년 건강검진 기록(만 ${age}세, ${genderText})을 객관적 데이터 중심으로 분석하여 JSON 코칭 리포트를 작성하세요.

[분석 원칙]
1. 실제 수치 변화(예: "2024년 118 → 2026년 134 mg/dL")를 구체적으로 인용하세요.
2. 근육량·골격근량·기초대사량·HDL·eGFR의 상한 초과는 긍정 요소로 해석하세요.
3. 골격근량이 표준 이상이고 허리둘레·내장지방이 정상이라면 BMI 경미 초과는 근육형 체형으로 균형 있게 해석하세요.

[사용자 다개년 건강검진 데이터]
${JSON.stringify(compactRecords)}

[반환 JSON 형식 (마크다운 코드블록 없이 순수 JSON만 반환)]
{
  "overallSummary": "최근 검진 흐름 전체를 2~3문장으로 요약",
  "worseningTrends": [
    { "name": "주의·악화 추세 지표명", "change": "구체적 수치 변화", "advice": "관리 포인트 1문장" }
  ],
  "improvingTrends": [
    { "name": "개선·우수 지표명", "change": "구체적 수치 변화", "advice": "유지 포인트 1문장" }
  ],
  "doctorQuestions": ["의사에게 물어볼 질문 1", "질문 2", "질문 3"],
  "lifestyleTips": ["실천 행동 팁 1", "행동 팁 2", "행동 팁 3"]
}
`;

  const { parsed, usedModel } = await runGeminiJsonWithFallback({
    apiKey,
    model,
    fallbackModels,
    parts: [{ text: coachingPrompt }],
    onStatus,
    startStatus: `${model} 모델로 ${sorted.length}개년 변화 추세 코칭 생성 중...`,
  });

  return {
    generatedAt: new Date().toISOString().slice(0, 10),
    analyzedYears: sorted.map((c) => c.meta?.year).filter(Boolean),
    usedModel,
    overallSummary: String(parsed?.overallSummary || '').trim(),
    worseningTrends: Array.isArray(parsed?.worseningTrends) ? parsed.worseningTrends : [],
    improvingTrends: Array.isArray(parsed?.improvingTrends) ? parsed.improvingTrends : [],
    doctorQuestions: Array.isArray(parsed?.doctorQuestions) ? parsed.doctorQuestions : [],
    lifestyleTips: Array.isArray(parsed?.lifestyleTips) ? parsed.lifestyleTips : [],
  };
}