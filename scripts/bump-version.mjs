import fs from 'node:fs';
import path from 'node:path';

const mode = (process.argv[2] || 'minor').toLowerCase();
if (!['major', 'minor'].includes(mode)) {
  console.error('사용법: node scripts/bump-version.mjs [minor|major]');
  process.exit(1);
}

const appInfoPath = path.resolve('src/constants/appInfo.js');
const pkgPath = path.resolve('package.json');

const appInfoRaw = fs.readFileSync(appInfoPath, 'utf8');
const verMatch = appInfoRaw.match(/APP_VERSION\s*=\s*'v(\d+)\.(\d{2})'/);
if (!verMatch) {
  console.error('src/constants/appInfo.js에서 APP_VERSION 형식을 찾지 못했습니다.');
  process.exit(1);
}

let major = Number(verMatch[1]);
let minor = Number(verMatch[2]);

if (mode === 'major') {
  major += 1;
  minor = 0;
} else {
  minor += 1;
  if (minor >= 100) {
    major += 1;
    minor = 0;
  }
}

const nextVersion = `v${major}.${String(minor).padStart(2, '0')}`;
const today = new Date().toISOString().slice(0, 10);

const nextAppInfo = `export const APP_VERSION = '${nextVersion}';\nexport const APP_CREATOR = 'Made by Jay';\nexport const VERSION_UPDATED_AT = '${today}';\n`;
fs.writeFileSync(appInfoPath, nextAppInfo, 'utf8');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = `${major}.${minor}.0`;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

console.log(`버전 자동 업데이트 완료: v${verMatch[1]}.${verMatch[2]} -> ${nextVersion} (${today})`);