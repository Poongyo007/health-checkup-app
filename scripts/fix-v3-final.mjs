import fs from 'node:fs';

// 1. 누락된 src/data/recommendedScreenings.js 자동 생성
fs.mkdirSync('src/data', { recursive: true });

const screeningsCode = `// 기준 시점: 2026년 12월 (국민건강보험공단 국가건강검진 및 주요 의학회 권장 기준)
const SCREENING_CATALOG = [
  {
    id: 'GASTROSCOPY',
    name: '위내시경 (위암 검진)',
    type: '국가필수',
    intervalText: '2년마다',
    minAge: 40,
    maxAge: 99,
    gender: 'all',
    reason: '만 40세 이상 남녀 국가암검진 대상 (위염·위궤양·조기 위암 발견)',
    matchKeywords: ['위내시경', '상부위장관', '위장조영', 'gastroscopy', 'egd'],
    matchCodes: ['GASTROSCOPY', 'EGD'],
  },
  {
    id: 'COLONOSCOPY',
    name: '대장내시경 (대장암 검진)',
    type: '연령권장',
    intervalText: '5년마다 (용종 시 3년)',
    minAge: 45,
    maxAge: 80,
    gender: 'all',
    reason: '만 45~50세 이상 대장 용종 조기 절제 및 대장암 예방 (만 50세↑ 국가 분변잠혈 매년)',
    matchKeywords: ['대장내시경', '결장경', '분변잠혈', 'colonoscopy', 'fobt'],
    matchCodes: ['COLONOSCOPY', 'FOBT'],
  },
  {
    id: 'LIPID_PANEL',
    name: '이상지질혈증 4종 (콜레스테롤·중성지방)',
    type: '국가필수',
    intervalText: '4년마다 (국가) / 매년 권장',
    minAge: 24,
    maxAge: 99,
    gender: 'male',
    reason: '남성 만 24세 이상 국가검진 필수 항목 (심뇌혈관 질환 위험도 평가)',
    matchKeywords: ['ldl', 'hdl', '총콜레스테롤', '중성지방', '이상지질'],
    matchCodes: ['LDL', 'HDL', 'TC', 'TOTAL_CHOLESTEROL', 'TG', 'TRIGLYCERIDE'],
  },
  {
    id: 'LIPID_PANEL_F',
    name: '이상지질혈증 4종 (콜레스테롤·중성지방)',
    type: '국가필수',
    intervalText: '4년마다 (국가) / 매년 권장',
    minAge: 40,
    maxAge: 99,
    gender: 'female',
    reason: '여성 만 40세 이상 국가검진 필수 항목 (심뇌혈관 질환 위험도 평가)',
    matchKeywords: ['ldl', 'hdl', '총콜레스테롤', '중성지방', '이상지질'],
    matchCodes: ['LDL', 'HDL', 'TC', 'TOTAL_CHOLESTEROL', 'TG', 'TRIGLYCERIDE'],
  },
  {
    id: 'HEP_B',
    name: 'B형간염 항원·항체 검사',
    type: '국가필수',
    intervalText: '만 40세 1회 (항체 미보유 시 확인)',
    minAge: 40,
    maxAge: 70,
    gender: 'all',
    reason: '간암 주요 원인인 B형간염 보균 여부 및 예방접종 항체 확인',
    matchKeywords: ['b형간염', 'b형 간염', 'hbsag', 'hbsab', 'anti-hbs'],
    matchCodes: ['HBSAG', 'HBSAB', 'HEP_B'],
  },
  {
    id: 'HEP_C',
    name: 'C형간염 항체 검사',
    type: '국가필수',
    intervalText: '만 56세 1회 (생애 최초 확인)',
    minAge: 56,
    maxAge: 99,
    gender: 'all',
    reason: '국가건강검진 도입 항목 (무증상 만성 C형간염 조기 완치 가능)',
    matchKeywords: ['c형간염', 'c형 간염', 'hcv', 'anti-hcv'],
    matchCodes: ['HCV', 'HCVAB', 'ANTI_HCV'],
  },
  {
    id: 'LUNG_FUNC',
    name: '폐기능 검사 (폐활량 FVC·FEV1)',
    type: '국가필수',
    intervalText: '만 56세·66세 (흡연자 1~2년)',
    minAge: 56,
    maxAge: 99,
    gender: 'all',
    reason: '만성폐쇄성폐질환(COPD) 조기 발견을 위한 폐활량 검사',
    matchKeywords: ['폐기능', '폐활량', '노력성', 'fvc', 'fev1', 'spirometry'],
    matchCodes: ['FVC', 'FEV1', 'PFT'],
  },
  {
    id: 'ABDOMINAL_US',
    name: '상복부 초음파 (간·담낭·췌장·신장)',
    type: '연령권장',
    intervalText: '1~2년마다',
    minAge: 40,
    maxAge: 99,
    gender: 'all',
    reason: '지방간·담석·간낭종·신장결석 등 혈액검사로 안 보이는 복부 장기 확인',
    matchKeywords: ['상복부', '복부초음파', '복부 초음파', '간초음파', 'abdominal'],
    matchCodes: ['ABDOMINAL_US', 'LIVER_US'],
  },
  {
    id: 'EYE_FUNDUS',
    name: '안저검사 (녹내장·황반변성·당뇨망막병증)',
    type: '연령권장',
    intervalText: '1~2년마다',
    minAge: 40,
    maxAge: 99,
    gender: 'all',
    reason: '만 40세 이후 무증상으로 진행되는 3대 실명 질환 조기 발견',
    matchKeywords: ['안저', '안압', '망막', '녹내장', 'fundus', 'iop'],
    matchCodes: ['FUNDUS', 'EYE_FUNDUS', 'IOP'],
  },
  {
    id: 'THYROID_US',
    name: '갑상선 초음파',
    type: '연령권장',
    intervalText: '2~3년마다',
    minAge: 35,
    maxAge: 75,
    gender: 'all',
    reason: '갑상선 결절 및 기능 이상 확인 (가족력이나 증상 있을 시 권장)',
    matchKeywords: ['갑상선초음파', '갑상선 초음파', 'thyroid us'],
    matchCodes: ['THYROID_US'],
  },
  {
    id: 'PSA_TEST',
    name: '전립선특이항원 (PSA 혈액검사)',
    type: '연령권장',
    intervalText: '1~2년마다',
    minAge: 50,
    maxAge: 85,
    gender: 'male',
    reason: '만 50세 이상 남성 전립선비대증 및 전립선암 조기 선별 (채혈로 간편 확인)',
    matchKeywords: ['전립선', 'psa'],
    matchCodes: ['PSA', 'PROSTATE_US'],
  },
  {
    id: 'CAROTID_US',
    name: '경동맥 초음파 (뇌졸중·동맥경화 위험도)',
    type: '연령권장',
    intervalText: '2~3년마다',
    minAge: 50,
    maxAge: 85,
    gender: 'all',
    reason: '뇌로 가는 경동맥의 협착·혈전(플라크) 여부를 확인해 뇌졸중 예방',
    matchKeywords: ['경동맥', '동맥경화', 'carotid'],
    matchCodes: ['CAROTID_US'],
  },
  {
    id: 'LOW_DOSE_CHEST_CT',
    name: '저선량 흉부 CT (폐암 검진)',
    type: '연령권장',
    intervalText: '2년마다 (흡연력·고위험군)',
    minAge: 54,
    maxAge: 74,
    gender: 'all',
    reason: '일반 흉부 X-ray로 놓치기 쉬운 조기 폐결절·폐암 정밀 확인',
    matchKeywords: ['흉부ct', '흉부 ct', '저선량', '폐ct', 'chest ct', 'ldct'],
    matchCodes: ['CHEST_CT', 'LDCT'],
  },
  {
    id: 'BRAIN_MRA',
    name: '뇌 MRI / MRA (뇌혈관 검진)',
    type: '연령권장',
    intervalText: '3~5년마다',
    minAge: 60,
    maxAge: 85,
    gender: 'all',
    reason: '만 60세 이상 또는 고혈압·가족력 보유 시 뇌동맥류·미세경색 사전 확인',
    matchKeywords: ['뇌mri', '뇌 mri', '뇌mra', '뇌 mra', '뇌ct', 'brain'],
    matchCodes: ['BRAIN_MRI', 'BRAIN_MRA', 'BRAIN_CT'],
  },
  {
    id: 'CERVICAL_CANCER',
    name: '자궁경부암 검사 (세포진 검사)',
    type: '국가필수',
    intervalText: '2년마다',
    minAge: 20,
    maxAge: 80,
    gender: 'female',
    reason: '만 20세 이상 여성 국가암검진 무료 대상',
    matchKeywords: ['자궁경부', '자궁암', 'pap', 'cervical'],
    matchCodes: ['CERVICAL', 'PAP'],
  },
  {
    id: 'BREAST_MAMMO',
    name: '유방촬영술 (유방암 검진)',
    type: '국가필수',
    intervalText: '2년마다',
    minAge: 40,
    maxAge: 80,
    gender: 'female',
    reason: '만 40세 이상 여성 국가암검진 대상 (치밀유방 시 유방초음파 병행 권장)',
    matchKeywords: ['유방촬영', '유방초음파', '유방암', 'mammo', 'breast'],
    matchCodes: ['MAMMO', 'BREAST_US'],
  },
  {
    id: 'BONE_DENSITY',
    name: '골밀도 검사 (DEXA · 골다공증)',
    type: '국가필수',
    intervalText: '만 54·60·66세 (국가) / 2년 권장',
    minAge: 54,
    maxAge: 90,
    gender: 'female',
    reason: '폐경 이후 골감소증·골다공증 조기 예방',
    matchKeywords: ['골밀도', '골다공', 'dexa', 'bmd'],
    matchCodes: ['BMD', 'DEXA'],
  },
  {
    id: 'BONE_DENSITY_M',
    name: '골밀도 검사 (DEXA · 시니어 골건강)',
    type: '연령권장',
    intervalText: '2~3년마다',
    minAge: 65,
    maxAge: 95,
    gender: 'male',
    reason: '만 65세 이상 남성 노년기 골절 예방을 위한 골밀도 확인',
    matchKeywords: ['골밀도', '골다공', 'dexa', 'bmd'],
    matchCodes: ['BMD', 'DEXA'],
  },
  {
    id: 'DENTAL_CHECK',
    name: '구강검진 · 연 1회 스케일링',
    type: '국가필수',
    intervalText: '1년마다',
    minAge: 20,
    maxAge: 99,
    gender: 'all',
    reason: '치주질환은 심혈관·당뇨 악화와 직결되며 만 19세↑ 건강보험 연 1회 스케일링 적용',
    matchKeywords: ['구강', '치아', '치주', 'dental'],
    matchCodes: ['DENTAL'],
  },
];

export function getRecommendedScreenings({ birthYear, gender = 'male', checkups = [] }) {
  const currentYear = new Date().getFullYear();
  const numericBirth = Number(birthYear);
  const age =
    Number.isFinite(numericBirth) && numericBirth >= 1920 && numericBirth <= currentYear
      ? currentYear - numericBirth
      : null;

  if (age === null) {
    return { age: null, missingItems: [], coveredCount: 0 };
  }

  const existingHaystacks = [];
  const existingCodes = new Set();

  for (const c of checkups) {
    for (const p of c.procedures || []) {
      existingHaystacks.push(String(p.name || '').toLowerCase());
      if (p.code) existingCodes.add(String(p.code).toUpperCase());
    }
    for (const m of c.metrics || []) {
      existingHaystacks.push(String(m.name || '').toLowerCase());
      existingHaystacks.push(String(m.rawName || '').toLowerCase());
      if (m.code) existingCodes.add(String(m.code).toUpperCase());
    }
  }

  const eligible = SCREENING_CATALOG.filter((item) => {
    if (item.gender !== 'all' && item.gender !== gender) return false;
    return age >= item.minAge && age <= item.maxAge;
  });

  const missingItems = [];
  let coveredCount = 0;

  for (const item of eligible) {
    const codeHit = item.matchCodes.some((code) => existingCodes.has(code));
    const kwHit = item.matchKeywords.some((kw) =>
      existingHaystacks.some((h) => h.includes(kw.toLowerCase()))
    );
    if (codeHit || kwHit) coveredCount += 1;
    else missingItems.push(item);
  }

  missingItems.sort((a, b) => {
    if (a.type === b.type) return a.minAge - b.minAge;
    return a.type === '국가필수' ? -1 : 1;
  });

  return { age, missingItems, coveredCount };
}
`;

fs.writeFileSync('src/data/recommendedScreenings.js', screeningsCode, 'utf8');

// 2. BodyCompositionView.jsx에서 '종합검진으로 전환 / 인바디(월별) 전환' 버튼 및 함수만 안전하게 제거
const bodyPath = 'src/components/BodyCompositionView.jsx';
let bodySrc = fs.readFileSync(bodyPath, 'utf8').replace(/\r\n/g, '\n');
let btnRemoved = false;

const fnStart = bodySrc.indexOf('  const handleToggleRecordType = async () => {');
const fnEnd = bodySrc.indexOf('  const openEditModal = () => {');
if (fnStart !== -1 && fnEnd > fnStart) {
  bodySrc = bodySrc.slice(0, fnStart) + bodySrc.slice(fnEnd);
}

const onClickIdx = bodySrc.indexOf('onClick={handleToggleRecordType}');
if (onClickIdx !== -1) {
  const btnOpen = bodySrc.lastIndexOf('<button', onClickIdx);
  const btnClose = bodySrc.indexOf('</button>', onClickIdx);
  if (btnOpen !== -1 && btnClose !== -1) {
    bodySrc = bodySrc.slice(0, btnOpen) + bodySrc.slice(btnClose + '</button>'.length);
    btnRemoved = true;
  }
} else {
  btnRemoved = true;
}

fs.writeFileSync(bodyPath, bodySrc, 'utf8');
console.log('완료:', { screeningsCreated: true, toggleButtonRemoved: btnRemoved });