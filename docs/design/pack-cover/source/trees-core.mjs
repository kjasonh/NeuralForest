// 나무 모양을 만드는 규칙. 앱에는 넣지 않는다. 나무를 새로 뽑을 때만 쓴다.
export const KINDS = [
  { id: 'round',  name: '둥근 나무',   H: 40, h: t => .46 + t * .54, spread: t => 1.26 - t * .82, len: t => 15 + 8 * Math.sin(Math.PI * (t * .75 + .15)) },
  { id: 'tall',   name: '길쭉한 나무', H: 45, h: t => .34 + t * .64, spread: t => .82 - t * .42,  len: t => 13 - t * 4 },
  { id: 'wide',   name: '넓은 나무',   H: 33, h: t => .50 + t * .50, spread: t => 1.36 - t * .86, len: t => 21 - t * 6 },
  { id: 'fan',    name: '부채 나무',   H: 25, h: t => .60 + t * .40, spread: t => 1.04 - t * .94, len: t => 28 + t * 4, rate: .8, twig: .78 },
];
export const STAGES = [3, 6, 11, 20, 32]; // 단계마다 대표로 그리는 문서 수
const CX = 37, CY = 72, BASE = 101, LIMIT = 23.3; // 링 안쪽 반지름은 25.05

export function rng(s) {
  let a = 2166136261;
  for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619);
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const up = a => Math.max(-Math.PI + .12, Math.min(-.12, a)); // 아래로 처지는 가지를 막는다

export function shape(seed, docs, k) {
  const K = KINDS[k], r = rng(seed), g = .52 + .48 * Math.min(1, (docs - 2) / 26) ** .6;
  const count = Math.max(3, Math.round(Math.min(11, Math.round(2 + (docs - 2) ** .66)) * (K.rate ?? 1))), lean = (r() - .5) * 5, off = r(), first = r() < .5 ? -1 : 1, H = K.H * g;
  const lines = [], tips = [], nodes = [], at = t => [CX + lean * Math.sin(t * 2.6) * g, BASE - H * t];
  const twig = (q, x, y, a, len, w, dep, main, o) => {
    a = up(a);
    const a2 = up(a + (-Math.PI / 2 - a) * .34), mx = x + Math.cos(a) * len * .52, my = y + Math.sin(a) * len * .52, ex = mx + Math.cos(a2) * len * .5, ey = my + Math.sin(a2) * len * .5;
    o.l.push([x, y, mx, my, ex, ey, w]); o.p.push([ex, ey, main, q()]);
    if (dep) {
      const u = Math.cos(a) >= 0 ? 1 : -1; if (main) len *= K.twig ?? 1;
      twig(q, mx, my, a2 - u * (.4 + q() * .25), len * (.44 + q() * .12), w * .66, dep - 1, 0, o);
      twig(q, ex, ey, a2 + u * (.3 + q() * .2), len * (.36 + q() * .1), w * .66, dep - 1, 0, o);
      if (main) twig(q, ex, ey, a2 - u * (.3 + q() * .25), len * (.38 + q() * .1), w * .66, 0, 0, o);
    }
  };
  for (let i = 0; i < count; i++) {
    const t = (off + i * .618034) % 1, s = (i % 2 ? 1 : -1) * first, [x, y] = at(K.h(t)), a = -Math.PI / 2 + s * K.spread(t), len = K.len(t) * (.4 + g * .6);
    let z = 1, o;
    do { o = { l: [], p: [] }; twig(rng(seed + '/' + i), x, y, a, len * z, .72 + g * .36, docs > 4 ? 2 : 1, 1, o); z -= .07; } while (z > .3 && o.p.some(e => Math.hypot(e[0] - CX, e[1] - CY) > LIMIT));
    lines.push(...o.l); tips.push(...o.p.filter(e => !e[2])); nodes.push(o.p[0]);
  }
  return { lines, tips, nodes, g, trunk: [0, .12, .25, .38, .5, .62, .75, .88, 1].map(at) };
}

const n = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
/** 나무 하나를 path 몇 개로 줄인다. 점은 길이가 거의 0인 둥근 선이다. */
export function draw(seed, docs, k) {
  const o = shape(seed, docs, k), g = o.g, leaf = {}, line = {};
  for (const e of o.tips) { const r = n(Math.round((.85 + e[3] * .75) * (.6 + g * .5) * 5) / 2.5); leaf[r] = (leaf[r] ?? '') + `M${n(e[0])} ${n(e[1])}h.01`; }
  for (const l of o.lines) { const w = n(l[6]); line[w] = (line[w] ?? '') + `M${n(l[0])} ${n(l[1])}Q${l.slice(2, 6).map(n).join(' ')}`; }
  const e = 1.45 * (.5 + g * .5), wd = i => e * (1 - .66 * i / 8), T = o.trunk;
  const trunk = `M${n(37 - e * 2)} 111Q${n(37 - e)} 108 ${T.map((p, i) => (i ? 'L' : '') + n(p[0] - wd(i)) + ' ' + n(p[1])).join('')}L${[...T].reverse().map((p, i) => n(p[0] + wd(8 - i)) + ' ' + n(p[1])).join('L')}Q${n(37 + e)} 108 ${n(37 + e * 2)} 111z`;
  const paths = m => Object.entries(m).map(([w, d]) => `<path stroke-width="${w}" d="${d}"/>`).join('');
  return `<g fill="none" stroke-linecap="round"><g stroke="var(--tree-leaf)">${paths(leaf)}</g><g stroke="var(--tree-ink)">${paths(line)}<path stroke-width="${n(2 * (1.3 + g * .45))}" d="${o.nodes.map(p => `M${n(p[0])} ${n(p[1])}h.01`).join('')}"/></g></g><path fill="var(--tree-ink)" d="${trunk}"/>`;
}
/** 낮을수록 좌우가 고르고 가지 끝이 서로 붙지 않는다 */
export function score(seed, k) {
  let sc = 0;
  for (const d of STAGES) {
    const o = shape(seed, d, k), all = [...o.tips, ...o.nodes]; let l = 0, r = 0, mn = 99;
    for (const e of all) { const x = e[0] - CX; x < 0 ? l -= x : r += x; }
    o.nodes.forEach((a, i) => o.nodes.slice(0, i).forEach(b => { mn = Math.min(mn, Math.hypot(a[0] - b[0], a[1] - b[1])); }));
    sc += Math.abs(l - r) / (l + r) * 3 + Math.max(0, 4.5 - mn) * .35;
  }
  return sc;
}
