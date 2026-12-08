import Dexie from 'dexie';

// 기기 내 영구 저장용 IndexedDB 인스턴스 생성
export const db = new Dexie('HealthCheckupDB');

db.version(1).stores({
  checkups: 'id, year, date', // 연도별 건강검진 전체 데이터
  settings: 'key',            // API 키, 즐겨찾기 항목, 사용자 설정
});

// UI 테스트용 3개년(2024~2026) 정밀검진 샘플 데이터
const SAMPLE_CHECKUPS = [
  {
    id: 'checkup_2024_10_12',
    meta: {
      year: 2024,
      date: '2024-10-12',
      hospital: 'OO대학병원 건강증진센터',
      summary: '전반적 양호. 경도 지방간 및 위염 소견으로 식단 관리 권장.',
    },
    metrics: [
      { category: '신체계측', code: 'BP_SYS', name: '수축기 혈압', rawName: '혈압(최고)', displayValue: '122', numericValue: 122, unit: 'mmHg', refText: '120 미만', refMin: 90, refMax: 119, status: '주의' },
      { category: '혈당', code: 'GLUCOSE_FASTING', name: '공복혈당', rawName: '식전혈당(FBS)', displayValue: '94', numericValue: 94, unit: 'mg/dL', refText: '70~99', refMin: 70, refMax: 99, status: '정상' },
      { category: '지질', code: 'CHOL_LDL', name: 'LDL 콜레스테롤', rawName: '저밀도콜레스테롤', displayValue: '124', numericValue: 124, unit: 'mg/dL', refText: '130 미만', refMin: 0, refMax: 129, status: '정상' },
      { category: '간기능', code: 'LIVER_ALT', name: 'ALT (GPT)', rawName: 'ALT', displayValue: '32', numericValue: 32, unit: 'U/L', refText: '40 이하', refMin: 0, refMax: 40, status: '정상' },
      { category: '요검사', code: 'URINE_PROTEIN', name: '요단백', rawName: '소변단백질', displayValue: '음성(-)', numericValue: null, unit: '', refText: '음성', refMin: null, refMax: null, status: '정상' },
    ],
    procedures: [
      { category: '내시경', code: 'ENDOSCOPY_GASTRIC', name: '위내시경', finding: '만성 표재성 위염', recommendation: '2년 후 정기 위내시경 권장', status: '정상', intervalYears: 2, nextDueYear: 2026 },
      { category: '내시경', code: 'ENDOSCOPY_COLON', name: '대장내시경', finding: '상행결장 4mm 용종 1개 절제 (조직: 저등급 선종)', recommendation: '3년 후 추적 대장내시경 요망', status: '추적관찰', intervalYears: 3, nextDueYear: 2027 },
      { category: '초음파', code: 'ULTRASOUND_ABDOMEN', name: '상복부 초음파', finding: '경도 지방간', recommendation: '매년 추적 권장', status: '주의', intervalYears: 1, nextDueYear: 2025 },
    ],
  },
  {
    id: 'checkup_2025_10_18',
    meta: {
      year: 2025,
      date: '2025-10-18',
      hospital: 'XX종합병원 검진센터',
      summary: 'LDL 콜레스테롤 경계 상승. 유산소 운동 지속 및 내년 위내시경 수검 필요.',
    },
    metrics: [
      { category: '신체계측', code: 'BP_SYS', name: '수축기 혈압', rawName: '수축기혈압', displayValue: '118', numericValue: 118, unit: 'mmHg', refText: '120 미만', refMin: 90, refMax: 119, status: '정상' },
      { category: '혈당', code: 'GLUCOSE_FASTING', name: '공복혈당', rawName: '공복혈당', displayValue: '98', numericValue: 98, unit: 'mg/dL', refText: '70~99', refMin: 70, refMax: 99, status: '정상' },
      { category: '지질', code: 'CHOL_LDL', name: 'LDL 콜레스테롤', rawName: 'LDL-C', displayValue: '138', numericValue: 138, unit: 'mg/dL', refText: '130 미만', refMin: 0, refMax: 129, status: '주의' },
      { category: '간기능', code: 'LIVER_ALT', name: 'ALT (GPT)', rawName: 'GPT(ALT)', displayValue: 26, numericValue: 26, unit: 'U/L', refText: '40 이하', refMin: 0, refMax: 40, status: '정상' },
      { category: '요검사', code: 'URINE_PROTEIN', name: '요단백', rawName: '요단백', displayValue: '음성(-)', numericValue: null, unit: '', refText: '음성', refMin: null, refMax: null, status: '정상' },
    ],
    procedures: [
      { category: '초음파', code: 'ULTRASOUND_ABDOMEN', name: '상복부 초음파', finding: '지방간 호전 (정상 범위)', recommendation: '1년 후 정기 검사', status: '정상', intervalYears: 1, nextDueYear: 2026 },
      { category: 'CT', code: 'CT_CHEST_LD', name: '저선량 흉부 CT', finding: '폐 실질 특이 병변 없음', recommendation: '2년 후 추적 권장', status: '정상', intervalYears: 2, nextDueYear: 2027 },
    ],
  },
  {
    id: 'checkup_2026_10_20',
    meta: {
      year: 2026,
      date: '2026-10-20',
      hospital: 'XX종합병원 검진센터',
      summary: '체중 및 간수치 매우 양호. 내년(2027년) 대장내시경 및 흉부 CT 추적 시기 도래.',
    },
    metrics: [
      { category: '신체계측', code: 'BP_SYS', name: '수축기 혈압', rawName: '수축기혈압', displayValue: '115', numericValue: 115, unit: 'mmHg', refText: '120 미만', refMin: 90, refMax: 119, status: '정상' },
      { category: '혈당', code: 'GLUCOSE_FASTING', name: '공복혈당', rawName: '공복혈당', displayValue: '91', numericValue: 91, unit: 'mg/dL', refText: '70~99', refMin: 70, refMax: 99, status: '정상' },
      { category: '지질', code: 'CHOL_LDL', name: 'LDL 콜레스테롤', rawName: 'LDL-C', displayValue: '119', numericValue: 119, unit: 'mg/dL', refText: '130 미만', refMin: 0, refMax: 129, status: '정상' },
      { category: '간기능', code: 'LIVER_ALT', name: 'ALT (GPT)', rawName: 'GPT(ALT)', displayValue: '21', numericValue: 21, unit: 'U/L', refText: '40 이하', refMin: 0, refMax: 40, status: '정상' },
      { category: '요검사', code: 'URINE_PROTEIN', name: '요단백', rawName: '요단백', displayValue: '음성(-)', numericValue: null, unit: '', refText: '음성', refMin: null, refMax: null, status: '정상' },
    ],
    procedures: [
      { category: '내시경', code: 'ENDOSCOPY_GASTRIC', name: '위내시경', finding: '정상 점막, 특이 소견 없음', recommendation: '2년 후 정기 위내시경', status: '정상', intervalYears: 2, nextDueYear: 2028 },
      { category: '초음파', code: 'ULTRASOUND_ABDOMEN', name: '상복부 초음파', finding: '특이 소견 없음', recommendation: '1년 후 정기 검사', status: '정상', intervalYears: 1, nextDueYear: 2027 },
    ],
  },
];

// 샘플 데이터 일괄 입력
export async function seedSampleData() {
  await db.checkups.bulkPut(SAMPLE_CHECKUPS);
}

// 전체 데이터 초기화
export async function clearAllData() {
  await db.checkups.clear();
}

// 전체 데이터 JSON 백업 내보내기
export async function exportBackupJson() {
  const checkups = await db.checkups.toArray();
  const settings = await db.settings.toArray();
  return JSON.stringify({ exportedAt: new Date().toISOString(), checkups, settings }, null, 2);
}