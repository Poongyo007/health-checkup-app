import { GoogleGenAI } from '@google/genai';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Vite 번들 및 Capacitor 오프라인 환경에서도 동작하도록 로컬 워커 지정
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 브라우저 File 객체를 순수 Base64 문자열로 변환
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('PDF 파일을 읽는 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

// 암호 걸린 PDF를 로컬에서 해제 (디지털 텍스트 우선 추출, 스캔본만 이미지 변환)
async function decryptPdfToParts(file, password, onStatus) {
  onStatus?.('[v2] PDF 비밀번호 확인 및 암호 해제 중...');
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
    throw new Error(`PDF 열기 실패: ${err?.message || '파일이 손상되었거나 지원하지 않는 형식입니다.'}`);
  }

  const totalPages = pdfDoc.numPages;
  const maxPages = Math.min(totalPages, 30);

  // 1단계: 캔버스 렌더링 없이 텍스트 먼저 추출 (빠르고 WebView 호환 오류 없음)
  const pageTexts = [];
  let totalChars = 0;

  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    onStatus?.(`[v2] 암호 해제 완료 · 텍스트 추출 중 (${pageNum}/${maxPages})...`);
    try {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const text = (textContent?.items || [])
        .map((item) => ('str' in item ? `${item.str}${item.hasEOL ? '\n' : ' '}` : ''))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      if (text) {
        pageTexts.push(`[${pageNum}페이지]\n${text}`);
        totalChars += text.length;
      }
    } catch {
      // 개별 페이지 텍스트 추출 실패 시 건너뜀
    }
  }

  // 텍스트가 300자 이상 추출되면 캔버스 변환 없이 바로 텍스트 전달
  if (totalChars >= 300) {
    try {
      if (typeof pdfDoc?.destroy === 'function') {
        await pdfDoc.destroy();
      }
    } catch {
      // 메모리 정리 오류 무시
    }
    return [
      {
        text: `[암호 해제된 건강검진 PDF 전체 텍스트 (${maxPages}쪽)]\n\n${pageTexts.join('\n\n')}`,
      },
    ];
  }

  // 2단계: 스캔 이미지 PDF(텍스트 부족)인 경우에만 안전하게 JPEG 이미지로 변환
  const imageParts = [];
  for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
    onStatus?.(`[v2] 스캔 PDF 감지 · 이미지 변환 중 (${pageNum}/${maxPages})...`);
    try {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.4 });

      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvas, canvasContext: context, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      imageParts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: base64,
        },
      });

      canvas.width = 0;
      canvas.height = 0;
    } catch (renderErr) {
      throw new Error(`[이미지 변환 ${pageNum}쪽 오류] ${renderErr?.message || renderErr}`);
    }
  }

  try {
    if (typeof pdfDoc?.destroy === 'function') {
      await pdfDoc.destroy();
    }
  } catch {
    // 메모리 정리 오류 무시
  }

  if (imageParts.length === 0) {
    throw new Error('암호 해제된 PDF에서 읽을 수 있는 텍스트나 이미지를 찾지 못했습니다.');
  }
  return imageParts;
}

// 현재 API 키에서 호출 가능한 최신 Gemini 모델 목록 실시간 조회
export async function fetchAvailableModels(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) {
    throw new Error('먼저 Gemini API 키를 입력해 주세요.');
  }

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
      return {
        id,
        label: m.displayName ? `${m.displayName} (${id})` : id,
      };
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
        metricMap.set(m.code, `${m.code}: ${m.name} (${m.category || '기타'})`);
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
    if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
      return Number(cleaned);
    }
  }
  return null;
}

function normalizeCheckupData(raw) {
  const meta = raw?.meta || {};
  const rawDate = String(meta.date || '').trim();
  const yearMatch = rawDate.match(/(19|20)\d{2}/);
  const year = Number(meta.year) || (yearMatch ? Number(yearMatch[0]) : new Date().getFullYear());
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : `${year}-01-01`;

  const metrics = Array.isArray(raw?.metrics)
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

  return {
    id: `checkup_${year}_${date.replace(/-/g, '_')}`,
    meta: {
      year,
      date,
      hospital: String(meta.hospital || '검진기관 미상').trim(),
      summary: String(meta.summary || '').trim(),
    },
    metrics,
    procedures,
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

export async function parseCheckupPdf({
  file,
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
  if (!file) {
    throw new Error('분석할 건강검진 PDF 파일을 선택해 주세요.');
  }

  let contentParts = [];
  if (password && password.trim()) {
    contentParts = await decryptPdfToParts(file, password, onStatus);
  } else {
    onStatus?.('[v2] PDF 파일을 읽는 중...');
    const base64Data = await fileToBase64(file);
    contentParts = [
      {
        inlineData: {
          mimeType: 'application/pdf',
          data: base64Data,
        },
      },
    ];
  }

  const { metricsText, procsText } = buildExistingContext(existingCheckups);

  const prompt = `
당신은 대한민국 건강검진 결과지 전문 의료 데이터 구조화 AI입니다.
첨부된 건강검진 문서의 **모든 페이지**를 정밀하게 분석하여, 누락되는 검사 항목이 단 하나도 없도록 아래 JSON 구조로 정확히 추출하세요.

[핵심 추출 규칙]
1. 전수 추출: 신체계측 및 체성분/인바디(신장 HEIGHT, 체중 WEIGHT, 체질량지수 BMI, 허리둘레 WAIST, 골격근량 SKELETAL_MUSCLE, 체지방량 BODY_FAT_MASS, 체지방률 BODY_FAT_PERCENT, 내장지방 VISCERAL_FAT, 기초대사량 BMR, 혈압, 시력, 청력, 안압), 혈액검사(빈혈, 혈당, 당화혈색소, 지질, 간기능, 신장기능, 갑상선, 전해질, 염증수치, 종양표지자, 간염항체 등), 소변검사, 대변검사, 폐기능, 심전도 등 표에 기재된 **모든 항목**을 빠짐없이 metrics 배열에 넣으세요.
2. 영상·내시경 추출: 위내시경, 대장내시경, 상복부·갑상선·경동맥·전립선 초음파, 흉부 X-ray, 저선량 흉부 CT, 뇌 MRI/MRA, 골밀도 등 서술형 소견이 있는 검사는 모두 \`procedures\` 배열에 넣으세요.
3. 기존 항목 코드 재사용 (매우 중요):
   아래 기존 DB 항목과 동일한 검사라면 병원 표기명이 달라도 반드시 기존 \`code\`와 표준 \`name\`을 그대로 사용하세요. 목록에 없는 새 항목만 일관된 영문 대문자 스네이크 케이스(예: HBA1C, VITAMIN_D, TUMOR_CEA)로 새 \`code\`를 만드세요.
   - 기존 수치 항목(metrics):
${metricsText}
   - 기존 영상·내시경(procedures):
${procsText}
4. 수치/문자 분리:
   - \`displayValue\`: 문서에 적힌 결과 원문 문자열 (예: "96", "음성(-)", "1.0/1.2", "정상")
   - \`numericValue\`: 순수 숫자로 그래프를 그릴 수 있으면 숫자(예: 96), 숫자 변환이 불가하면 null
5. 판정 상태(\`status\`): 반드시 "정상", "주의", "경계", "추적관찰", "이상", "질환의심" 중 가장 적합한 값으로 표기하세요.
6. 차기 검진 주기(\`intervalYears\`, \`nextDueYear\`):
   - 의사 권고 소견에 특정 주기(예: "1년 후 추적", "3년 뒤 대장내시경")가 명시되어 있으면 그 값을 최우선 반영하세요.
   - 명시가 없으면 기본 권장 주기를 적용하세요: 위내시경(2년), 대장내시경(용종 절제 시 3년, 미발견 시 5년), 상복부초음파(1년), 저선량 흉부 CT(2년), 기타(1년).
   - \`nextDueYear\` = \`meta.year\` + \`intervalYears\`.

[반환 JSON 형식 (마크다운 코드블록 없이 순수 JSON만 반환)]
{
  "meta": {
    "year": 2025,
    "date": "YYYY-MM-DD",
    "hospital": "병원명",
    "summary": "종합 판정 및 의사 주요 권고사항 요약"
  },
  "metrics": [
    {
      "category": "카테고리(신체계측/혈당/지질/간기능/신장/혈액/갑상선/종양표지자/요검사/안과/청력 등)",
      "code": "영문_표준_코드",
      "name": "표준 항목명",
      "rawName": "문서 원문 항목명",
      "displayValue": "원문 결과값 문자열",
      "numericValue": 96,
      "unit": "단위(없으면 빈 문자열)",
      "refText": "정상 참고치 원문(예: 70~99)",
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
      "recommendation": "의사 권고 사항(없으면 빈 문자열)",
      "status": "정상",
      "intervalYears": 2,
      "nextDueYear": 2027
    }
  ]
}
`;

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

  // 선택 모델 + 대체 가용 모델 큐 구성 (최대 6개 모델까지 순차 시도)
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
          onStatus?.(`[v2] ${activeModel} 모델로 전체 항목 분석 중...`);
        } else if (mIdx > 0 && attempt === 0) {
          onStatus?.(`[v2] 서버 혼잡으로 대체 모델(${activeModel})로 자동 전환 중...`);
        } else {
          onStatus?.(`[v2] ${activeModel} 재시도 중 (${attempt}/${maxRetries})...`);
        }

        const response = await ai.models.generateContent({
          model: activeModel,
          contents: [
            {
              role: 'user',
              parts: [...contentParts, { text: prompt }],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        });

        const rawText = typeof response.text === 'function' ? response.text() : response.text;
        if (!rawText) {
          throw new Error('AI 응답이 비어 있습니다. PDF 파일 상태를 확인해 주세요.');
        }

        const parsed = safeParseJson(rawText);
        return {
          checkup: normalizeCheckupData(parsed),
          usedModel: activeModel,
        };
      } catch (err) {
        lastError = err;

        // 404 응답에 대체 모델 안내("use models/...")가 있으면 다음 시도로 즉시 삽입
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
            `[v2] ${activeModel} 서버 혼잡(503/429) 감지 · ${waitMs / 1000}초 후 자동 재시도 (${attempt + 1}/${maxRetries})...`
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

  throw lastError || new Error('PDF 분석에 실패했습니다. 잠시 후 다시 시도해 주세요.');
}