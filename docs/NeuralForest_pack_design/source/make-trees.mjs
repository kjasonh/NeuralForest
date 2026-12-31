// 나무 100그루(종류 4 × 모양 5 × 단계 5)를 pack-trees.svg 한 파일로 만든다.
// 실행: node make-trees.mjs   마음에 안 드는 나무는 PICK의 번호를 다른 것(예: s12)으로 바꾸고 다시 돌린다.
import fs from 'node:fs';
import { KINDS, STAGES, draw } from './trees-core.mjs';

export const PICK = [
  ['s572', 's541', 's158', 's391', 's436'],
  ['s514', 's321', 's275', 's39', 's165'],
  ['s165', 's364', 's537', 's489', 's295'],
  ['s361', 's144', 's445', 's82', 's547'],
];
const symbols = [], sheet = [];
PICK.forEach((seeds, k) => seeds.forEach((seed, v) => STAGES.forEach((docs, s) => {
  const id = `tree-${KINDS[k].id}-${v + 1}-${s + 1}`;
  symbols.push(`<symbol id="${id}" overflow="visible">${draw(seed, docs, k)}</symbol>`);
  sheet.push(`<use href="#${id}" x="${(k * 5 + v) * 60 - 7 + k * 20}" y="${s * 76 - 40}"/>`);
})));
fs.writeFileSync('pack-trees.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1260 380" style="--tree-ink:#115785;--tree-leaf:#70a6d3">
<title>카드팩 나무 100그루</title>
${symbols.join('\n')}
<g id="sheet">${sheet.join('')}</g>
</svg>
`);
console.log(symbols.length + '그루');
