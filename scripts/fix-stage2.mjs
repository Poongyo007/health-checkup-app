import fs from 'node:fs';

function ensureCreateElementImport(src) {
  if (src.includes('createElement')) return src;
  return src.replace(
    /import\s*\{\s*useState\s*,\s*useMemo\s*\}\s*from\s*['"]react['"]\s*;?/,
    "import { useState, useMemo, createElement } from 'react';"
  );
}

// 1. BodyCompositionView.jsx 깨진 태그 자동 복구
const bodyPath = 'src/components/BodyCompositionView.jsx';
let bodySrc = fs.readFileSync(bodyPath, 'utf8');
bodySrc = ensureCreateElementImport(bodySrc);

const cleanGaugeBlock = `{createElement(InBodyGaugeBar, {
            label: '체중',
            value: activeEntry.values.WEIGHT,
            unit: 'kg',
            minScale: stdWeight * 0.55,
            stdMin: stdWeight * 0.85,
            stdMax: stdWeight * 1.15,
            maxScale: stdWeight * 1.6,
            isHigherBetter: false,
            onInfo: () =>
              setInfoModalItem({
                code: 'WEIGHT',
                name: '체중',
                category: '신체계측',
                displayValue: activeEntry.values.WEIGHT ?? '-',
                unit: 'kg',
              }),
          })}
          {createElement(InBodyGaugeBar, {
            label: '골격근량',
            value: activeEntry.values.SKELETAL_MUSCLE,
            unit: 'kg',
            minScale: stdMuscle * 0.65,
            stdMin: stdMuscle * 0.9,
            stdMax: stdMuscle * 1.1,
            maxScale: stdMuscle * 1.45,
            isHigherBetter: true,
            onInfo: () =>
              setInfoModalItem({
                code: 'SKELETAL_MUSCLE',
                name: '골격근량',
                category: '신체계측',
                displayValue: activeEntry.values.SKELETAL_MUSCLE ?? '-',
                unit: 'kg',
              }),
          })}
          {createElement(InBodyGaugeBar, {
            label: '체지방량',
            value: activeEntry.values.BODY_FAT_MASS,
            unit: 'kg',
            minScale: stdFat * 0.3,
            stdMin: stdFat * 0.8,
            stdMax: stdFat * 1.6,
            maxScale: stdFat * 2.6,
            isHigherBetter: false,
            onInfo: () =>
              setInfoModalItem({
                code: 'BODY_FAT_MASS',
                name: '체지방량',
                category: '신체계측',
                displayValue: activeEntry.values.BODY_FAT_MASS ?? '-',
                unit: 'kg',
              }),
          })}
          <div className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {createElement(InBodyGaugeBar, {
              label: '체질량지수 (BMI)',
              value: activeEntry.values.BMI,
              unit: 'kg/m²',
              minScale: 14,
              stdMin: 18.5,
              stdMax: 22.9,
              maxScale: 34,
              isHigherBetter: false,
              onInfo: () =>
                setInfoModalItem({
                  code: 'BMI',
                  name: '체질량지수(BMI)',
                  category: '신체계측',
                  displayValue: activeEntry.values.BMI ?? '-',
                  unit: 'kg/m²',
                }),
            })}
            {createElement(InBodyGaugeBar, {
              label: '체지방률',
              value: activeEntry.values.BODY_FAT_PERCENT,
              unit: '%',
              minScale: 5,
              stdMin: gender === 'female' ? 18 : 10,
              stdMax: gender === 'female' ? 28 : 20,
              maxScale: 42,
              isHigherBetter: false,
              onInfo: () =>
                setInfoModalItem({
                  code: 'BODY_FAT_PERCENT',
                  name: '체지방률',
                  category: '신체계측',
                  displayValue: activeEntry.values.BODY_FAT_PERCENT ?? '-',
                  unit: '%',
                }),
            })}
            {createElement(InBodyGaugeBar, {
              label: '허리둘레',
              value: activeEntry.values.WAIST,
              unit: 'cm',
              minScale: 55,
              stdMin: gender === 'female' ? 62 : 70,
              stdMax: gender === 'female' ? 84.9 : 89.9,
              maxScale: 115,
              isHigherBetter: false,
              onInfo: () =>
                setInfoModalItem({
                  code: 'WAIST',
                  name: '허리둘레',
                  category: '신체계측',
                  displayValue: activeEntry.values.WAIST ?? '-',
                  unit: 'cm',
                }),
            })}
            {createElement(InBodyGaugeBar, {
              label: '내장지방 레벨',
              value: activeEntry.values.VISCERAL_FAT,
              unit: '레벨',
              minScale: 1,
              stdMin: 1,
              stdMax: 9,
              maxScale: 20,
              isHigherBetter: false,
              onInfo: () =>
                setInfoModalItem({
                  code: 'VISCERAL_FAT',
                  name: '내장지방레벨',
                  category: '신체계측',
                  displayValue: activeEntry.values.VISCERAL_FAT ?? '-',
                  unit: '레벨',
                }),
            })}
          </div>
        </div>`;

const bodyGaugeRe = new RegExp(
  '\\x3cInBodyGaugeBar[\\s\\S]*?(?=\\s*\\x3c/section\\x3e\\s*\\{/\\*\\s*4\\.)'
);
const modalRe = new RegExp('\\x3cMetricInfoModal[\\s\\S]*?/\\x3e');
const iconRe = new RegExp('\\x3cIcon[\\s\\S]*?/\\x3e');

const bodyGaugeOk = bodyGaugeRe.test(bodySrc);
bodySrc = bodySrc.replace(bodyGaugeRe, () => cleanGaugeBlock);

const bodyModalOk = modalRe.test(bodySrc);
bodySrc = bodySrc.replace(
  modalRe,
  () =>
    '{createElement(MetricInfoModal, { item: infoModalItem, onClose: () => setInfoModalItem(null) })}'
);

fs.writeFileSync(bodyPath, bodySrc, 'utf8');
console.log('BodyCompositionView.jsx 수정 완료:', {
  gaugeFixed: bodyGaugeOk,
  modalFixed: bodyModalOk,
});

// 2. YearlyView.jsx 깨진 태그 자동 복구
const yearlyPath = 'src/components/YearlyView.jsx';
let yearlySrc = fs.readFileSync(yearlyPath, 'utf8');
yearlySrc = ensureCreateElementImport(yearlySrc);

const yearlyIconOk = iconRe.test(yearlySrc);
yearlySrc = yearlySrc.replace(
  iconRe,
  () => '{createElement(Icon, { className: `w-4 h-4 shrink-0 ${card.accent}` })}'
);

const yearlyModalOk = modalRe.test(yearlySrc);
yearlySrc = yearlySrc.replace(
  modalRe,
  () =>
    '{createElement(MetricInfoModal, { item: infoModalItem, onClose: () => setInfoModalItem(null) })}'
);

fs.writeFileSync(yearlyPath, yearlySrc, 'utf8');
console.log('YearlyView.jsx 수정 완료:', {
  iconFixed: yearlyIconOk,
  modalFixed: yearlyModalOk,
});