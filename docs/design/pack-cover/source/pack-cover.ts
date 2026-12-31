/** 카드팩 표지. 크기 단위는 팩의 가로 74, 세로 144.3 (1 : 1.95)이다. */
export const PACK_VIEWBOX = '-1 -1 76 146.3';

export type TreeKind = 0 | 1 | 2 | 3;
/** 0~4는 모양 1~5, 5~9는 같은 모양을 좌우로 뒤집은 것 */
export type TreeLook = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export const TREE_KINDS = ['round', 'tall', 'wide', 'fan'] as const; // 둥근, 길쭉한, 넓은, 부채

/** 문서 수 → 자란 단계 1~5 */
export const treeStage = (docs: number) => (docs < 4 ? 1 : docs < 8 ? 2 : docs < 15 ? 3 : docs < 26 ? 4 : 5);

/** 가장 덜 쓴 번호. 같으면 앞 번호. */
function leastUsed(size: number, used: readonly number[]): number {
  const count = Array.from({ length: size }, (_, i) => used.filter((u) => u === i).length);
  return count.indexOf(Math.min(...count));
}
/** 큰 팩이 생길 때 한 번. used는 이미 있는 큰 팩들의 나무 종류 */
export const pickTreeKind = (used: readonly number[]) => leastUsed(4, used) as TreeKind;
/** 카드팩이 상자에 들어갈 때 한 번. used는 같은 상자에 있는 카드팩들의 나무 모양 */
export const pickTreeLook = (used: readonly number[]) => leastUsed(10, used) as TreeLook;

/** pack-trees.svg 안의 나무 번호. 예: tree-round-3-4 */
export const treeId = (kind: TreeKind, look: TreeLook, docs: number) => `tree-${TREE_KINDS[kind]}-${(look % 5) + 1}-${treeStage(docs)}`;

/** 한글 한 자를 0.94, 나머지를 0.6으로 본 글자 폭 */
const textWidth = (s: string) => [...s].reduce((w, ch) => w + (/[ㄱ-힣]/.test(ch) ? 0.94 : 0.6), 0);
const NAME_WIDTH = 62;

/** 이름 배치. 한 줄에 들어가면 한 줄, 길면 두 줄, 더 길면 말줄임표 */
export function layoutName(name: string): { size: number; lines: { text: string; y: number }[]; countY: number } {
  const one = NAME_WIDTH / textWidth(name);
  if (one >= 10) return { size: Math.min(14, one), lines: [{ text: name, y: 31.5 }], countY: 42.5 };
  const size = 10, max = NAME_WIDTH / size, chars = [...name];
  const fits = (from: number, to: number) => textWidth(chars.slice(from, to).join('').trim()) <= max;
  let cut = chars.length;
  while (!fits(0, cut)) cut--;
  const space = chars.lastIndexOf(' ', cut);            // 띄어쓰기가 있으면 거기서 나눈다
  const half = Math.floor(chars.length / 2);            // 없으면 절반에서 나눈다
  if (space > 0) cut = space;
  else if (half < cut && fits(half, chars.length)) cut = half;
  let second = chars.slice(cut).join('').trim();
  if (textWidth(second) > max) {
    while (textWidth(second + '…') > max) second = [...second].slice(0, -1).join('');
    second += '…';
  }
  return { size, lines: [{ text: chars.slice(0, cut).join('').trim(), y: 25.5 }, { text: second, y: 35.8 }], countY: 45.6 };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** 참고 마크업. 앱에서는 같은 구조를 앱의 구성 요소로 옮긴다. */
export function packCoverSvg(p: { name: string; docs: number; kind: TreeKind; look: TreeLook; trees?: string }): string {
  const { size, lines, countY } = layoutName(p.name);
  const flip = p.look >= 5 ? ' translate(74 0) scale(-1 1)' : '';
  return `<svg class="pack" viewBox="${PACK_VIEWBOX}" style="--pack-hill-shift:${(p.look % 3) * 1.6}">
  <use href="#pack-back"/>
  <use href="${p.trees ?? ''}#${treeId(p.kind, p.look, p.docs)}" transform="translate(-3.7 1.8) scale(1.1)${flip}"/>
  <use href="#pack-front"/>
  <g class="pack-name" font-size="${+size.toFixed(2)}">${lines.map((l) => `<text x="37" y="${l.y}">${esc(l.text)}</text>`).join('')}</g>
  <text class="pack-count" x="37" y="${countY}">문서 ${p.docs}</text>
</svg>`;
}
