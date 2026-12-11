import fs from 'node:fs';

// 1. src/App.jsx: 기존 DB의 30cm 미만 허리둘레(0.9cm 등)를 복부지방률(WHR)로 자동 보정
const appPath = 'src/App.jsx';
let appSrc = fs.readFileSync(appPath, 'utf8');
let appPatched = false;

if (!appSrc.includes("code: 'WHR'")) {
  const target = "  return metrics.map((m) => {\n    if (!m || !m.status || m.status === '정상') return m;";
  const replacement = `  return metrics.map((m) => {
    if (!m) return m;
    const preCode = String(m.code || '').toUpperCase();
    const preName = String(m.name || '').toLowerCase();
    const preNum = extractNum(m);
    if (
      (preCode === 'WAIST' || preName.includes('허리둘레') || preName.includes('복부둘레')) &&
      preNum !== null &&
      preNum > 0 &&
      preNum < 30
    ) {
      return { ...m, code: 'WHR', name: '복부지방률(WHR)', unit: '' };
    }
    if (!m.status || m.status === '정상') return m;`;

  if (appSrc.includes(target)) {
    appSrc = appSrc.replace(target, replacement);
    fs.writeFileSync(appPath, appSrc, 'utf8');
    appPatched = true;
  }
} else {
  appPatched = true;
}

// 2. src/components/BodyCompositionView.jsx: WAIST < 30cm 차단 + 기존 기록 인바디(월별) 전환 버튼 추가
const bodyPath = 'src/components/BodyCompositionView.jsx';
let bodySrc = fs.readFileSync(bodyPath, 'utf8');
let waistPatched = false;
let togglePatched = false;

// 2-1. WAIST 스펙에서 30cm 미만(WHR) 제외
if (!bodySrc.includes('waistNum < 30')) {
  const waistRe = /code:\s*'WAIST'[\s\S]*?match:\s*\(\)\s*=>\s*false,/;
  const cleanWaist = `code: 'WAIST',
    name: '허리둘레',
    unit: 'cm',
    placeholder: '87.8',
    priorityMatch: (m) => {
      const code = String(m.code || '').toUpperCase();
      const name = String(m.name || m.rawName || '').trim().toLowerCase();
      if (code === 'WHR' || name.includes('지방률') || name.includes('ratio')) return false;
      const waistNum = extractNumeric(m);
      if (waistNum !== null && waistNum < 30) return false;
      return (
        code === 'WAIST' ||
        name.includes('허리둘레') ||
        name.includes('복부둘레') ||
        name.includes('waist')
      );
    },
    match: () => false,`;
  if (waistRe.test(bodySrc)) {
    bodySrc = bodySrc.replace(waistRe, cleanWaist);
    waistPatched = true;
  }
} else {
  waistPatched = true;
}

// 2-2. 기존 저장 기록을 인바디 전용(월별) <-> 종합검진(연도별) 전환하는 버튼 추가
if (!bodySrc.includes('handleToggleRecordType')) {
  const fnAnchor = '  const openEditModal = () => {';
  const toggleFn = `  const handleToggleRecordType = async () => {
    const nextType = activeEntry.isInbody ? 'checkup' : 'inbody';
    const msg =
      nextType === 'inbody'
        ? \`\${activeEntry.periodLabel} 기록을 [인바디 전용(월별)]으로 전환할까요?\\n(연도별·연도비교 탭에서 빠지고 체성분 탭에 연·월로 표시됩니다.)\`
        : \`\${activeEntry.periodLabel} 기록을 [종합 건강검진(연도별)]으로 전환할까요?\`;
    if (!window.confirm(msg)) return;
    await db.checkups.update(activeEntry.id, { recordType: nextType });
    await onDataChanged?.();
    setSaveNotice(
      nextType === 'inbody'
        ? '인바디 전용(월별)으로 전환되었습니다.'
        : '종합 건강검진(연도별)으로 전환되었습니다.'
    );
    setTimeout(() => setSaveNotice(''), 3000);
  };

  const openEditModal = () => {`;

  const btnRe =
    /<button[\s\S]*?onClick=\{openEditModal\}[\s\S]*?수치 입력·수정\s*<\/button>/;

  if (bodySrc.includes(fnAnchor) && btnRe.test(bodySrc)) {
    bodySrc = bodySrc.replace(fnAnchor, toggleFn);
    bodySrc = bodySrc.replace(
      btnRe,
      (origBtn) => `<div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={handleToggleRecordType}
              className="px-2.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold shrink-0"
              title="인바디 전용(월별)과 종합검진(연도별) 분류를 즉시 전환합니다"
            >
              {activeEntry.isInbody ? '종합검진으로 전환' : '인바디(월별) 전환'}
            </button>
            ${origBtn}
          </div>`
    );
    togglePatched = true;
  }
} else {
  togglePatched = true;
}

fs.writeFileSync(bodyPath, bodySrc, 'utf8');
console.log('패치 결과:', { appPatched, waistPatched, togglePatched });