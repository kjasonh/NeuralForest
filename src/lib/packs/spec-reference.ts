// 디자인 명세서 9장의 참고 코드를 그대로 옮긴 것입니다. rules.test.ts에서 결과를 견줄 때만 씁니다.
export type Tag = { name: string; source: 'ai' | 'rule' | 'manual' };
export type Doc = { id: string; title: string; tags: Tag[]; pages: string[] };
export type BigPack = { id: string; tags: string[]; locked: boolean };

/** 카드팩: 태그 이름 → 그 태그가 붙은 문서. 문서가 2개 이상인 태그만 팩이 된다. */
export function cardPacks(docs: Doc[]): Map<string, Doc[]> {
  const all = new Map<string, Doc[]>();
  for (const d of docs) for (const t of d.tags) all.set(t.name, [...(all.get(t.name) ?? []), d]);
  return new Map([...all].filter(([, list]) => list.length >= 2));
}

/** 두 문서에 함께 붙은 태그 수. 그래프의 선, 관련 문서, 등급이 모두 이 값을 쓴다. */
export const sharedTags = (a: Doc, b: Doc) =>
  a.tags.filter((t) => b.tags.some((u) => u.name === t.name)).length;

/** 한 문서에 함께 붙은 카드팩 태그의 짝. links.get('통계')?.get('실험설계') === 2 */
export function tagLinks(docs: Doc[], packs = cardPacks(docs)) {
  const links = new Map<string, Map<string, number>>([...packs.keys()].map((t) => [t, new Map()]));
  for (const d of docs) {
    const mine = d.tags.map((t) => t.name).filter((t) => packs.has(t));
    for (const a of mine) for (const b of mine) if (a !== b) links.get(a)!.set(b, (links.get(a)!.get(b) ?? 0) + 1);
  }
  return links;
}

const REGROUP_GAIN = 0.05;

/** 큰 팩: 함께 쓰이는 태그끼리 묶는다. saved는 저장해 둔 묶음, locked는 이름이나 색을 직접 바꾼 묶음이다. */
export function bigPacks(docs: Doc[], saved: BigPack[], newId: () => string): BigPack[] {
  const links = tagLinks(docs), tags = [...links.keys()];
  const degree = new Map(tags.map((t) => [t, [...links.get(t)!.values()].reduce((s, n) => s + n, 0)]));
  const total = Math.max(1, [...degree.values()].reduce((s, n) => s + n, 0));
  const deg = (g: string[]) => g.reduce((s, t) => s + degree.get(t)!, 0);
  const between = (a: string[], b: string[]) => a.reduce((s, x) => s + b.reduce((r, y) => r + (links.get(x)!.get(y) ?? 0), 0), 0);
  // 두 묶음을 합쳤을 때 좋아지는 정도(모듈러리티의 변화)
  const gain = (a: string[], b: string[]) => 2 * (between(a, b) / total - (deg(a) * deg(b)) / total ** 2);
  const score = (gs: { tags: string[] }[]) => gs.reduce((s, g) => s + between(g.tags, g.tags) / total - (deg(g.tags) / total) ** 2, 0);

  // 1. 저장된 묶음은 그대로 두고, 새 태그만 가장 어울리는 곳에 넣는다
  const kept: BigPack[] = saved.map((g) => ({ ...g, tags: g.tags.filter((t) => links.has(t)) })).filter((g) => g.tags.length);
  for (const t of tags) {
    if (kept.some((g) => g.tags.includes(t))) continue;
    const best = kept.map((g) => ({ g, v: gain([t], g.tags) })).sort((a, b) => b.v - a.v)[0];
    if (best && best.v > 1e-9) best.g.tags.push(t);
    else kept.push({ id: newId(), tags: [t], locked: false });
  }

  // 2. 처음부터 다시 묶어 본다. 직접 고친 묶음은 쪼개거나 서로 합치지 않는다
  const locked = kept.filter((g) => g.locked);
  const fresh: { tags: string[]; lock?: BigPack }[] = [
    ...locked.map((g) => ({ tags: saved.find((s) => s.id === g.id)!.tags.filter((t) => links.has(t)), lock: g })),
  ];
  for (const t of tags) if (!fresh.some((g) => g.tags.includes(t))) fresh.push({ tags: [t] });
  for (;;) {
    let best: { v: number; i: number; j: number } | null = null;
    for (let i = 0; i < fresh.length; i++) for (let j = i + 1; j < fresh.length; j++) {
      if (fresh[i].lock && fresh[j].lock) continue;
      const v = gain(fresh[i].tags, fresh[j].tags);
      if (v > 1e-9 && (!best || v > best.v + 1e-9)) best = { v, i, j };
    }
    if (!best) break;
    fresh[best.i].tags.push(...fresh[best.j].tags);
    fresh[best.i].lock ??= fresh[best.j].lock;
    fresh.splice(best.j, 1);
  }

  // 3. 뚜렷하게 나아질 때만 바꾼다. 가장 많이 겹치는 묶음이 번호(이름과 색)를 물려받는다
  if (saved.length && score(fresh) - score(kept) <= REGROUP_GAIN) return kept;
  const pairs = fresh.flatMap((g, i) => saved.map((s) => ({ i, s, n: g.lock ? (g.lock.id === s.id ? Infinity : 0) : g.tags.filter((t) => s.tags.includes(t)).length })))
    .filter((p) => p.n > 0).sort((a, b) => b.n - a.n);
  const heir = new Map<number, BigPack>();
  for (const p of pairs) if (!heir.has(p.i) && ![...heir.values()].includes(p.s)) heir.set(p.i, p.s);
  return fresh.map((g, i) => ({ id: heir.get(i)?.id ?? newId(), tags: g.tags, locked: heir.get(i)?.locked ?? false }));
}

/** 한글과 영문을 두 글자씩 자른다. "실험설계" → 실험, 험설, 설계 */
const bigrams = (s: string) => s.replace(/[^가-힣a-zA-Z0-9]+/g, ' ').split(' ')
  .flatMap((w) => Array.from({ length: Math.max(0, w.length - 1) }, (_, i) => w.slice(i, i + 2)));

const HEAD = 10_000;   // 앞부분 1만 자만 본다
const COMPARE = 30;    // 팩마다 최근 문서 30개까지만 견준다

/** 대표 팩. packs의 문서는 최근에 넣은 순서다. */
export function homePack(doc: Doc, packs: Map<string, Doc[]>): { name: string; why: 'one' | 'said' | 'near' } | null {
  const mine = doc.tags.map((t) => t.name).filter((t) => packs.has(t));
  if (!mine.length) return null;
  if (mine.length === 1) return { name: mine[0], why: 'one' };
  const bodyOf = (d: Doc) => d.pages.join(' ').slice(0, HEAD);

  // 1. 글에 팩 이름이 뚜렷하게 많이 나온다(두 번째보다 두 배 넘게). 제목에 있으면 세 번으로 친다
  const body = bodyOf(doc);
  const said = mine.map((name) => ({ name, n: (doc.title.includes(name) ? 3 : 0) + body.split(name).length - 1 })).sort((a, b) => b.n - a.n);
  if (said[0].n > 2 * said[1].n) return { name: said[0].name, why: 'said' };

  // 2. 글이 가장 비슷한 문서가 모인 팩(두 글자 단위 TF-IDF, 코사인 평균). 제목은 세 번 넣는다
  const near = new Map(mine.map((t) => [t, packs.get(t)!.filter((d) => d.id !== doc.id).slice(0, COMPARE)]));
  const corpus = [...new Map([doc, ...[...near.values()].flat()].map((d) => [d.id, d])).values()];
  const count = new Map(corpus.map((d) => {
    const m = new Map<string, number>();
    for (const g of bigrams(`${d.title} ${d.title} ${d.title} ${bodyOf(d)}`)) m.set(g, (m.get(g) ?? 0) + 1);
    return [d.id, m] as const;
  }));
  const df = new Map<string, number>();
  for (const m of count.values()) for (const g of m.keys()) df.set(g, (df.get(g) ?? 0) + 1);
  const vector = new Map([...count].map(([id, m]) => {
    const v = new Map([...m].map(([g, n]) => [g, (1 + Math.log(n)) * Math.log((corpus.length + 1) / df.get(g)!)] as const));
    const size = Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
    return [id, new Map([...v].map(([g, x]) => [g, x / size] as const))] as const;
  }));
  const cosine = (a: string, b: string) => [...vector.get(a)!].reduce((s, [g, x]) => s + x * (vector.get(b)!.get(g) ?? 0), 0);
  const ranked = mine.map((name) => {
    const others = near.get(name)!;
    return { name, v: others.reduce((s, d) => s + cosine(doc.id, d.id), 0) / others.length };
  }).sort((a, b) => b.v - a.v);
  return { name: ranked[0].name, why: 'near' };
}

export type Tier = 0 | 1 | 2 | 3 | 4;   // 홀로, 금, 은, 동, 기본

/** 카드 등급. 문서 번호 → 등급 */
export function tiers(docs: Doc[]): Map<string, Tier> {
  const score = new Map(docs.map((a) => [a.id, docs.reduce((s, b) => (a.id === b.id ? s : s + sharedTags(a, b)), 0)]));
  const n = docs.length;
  const seats = [n < 8 ? 0 : Math.max(1, Math.round(n * 0.05)), Math.max(1, Math.round(n * 0.15)), Math.max(1, Math.round(n * 0.3))];
  const out = new Map<string, Tier>();
  let tier = 0;
  for (const s of [...new Set(score.values())].sort((a, b) => b - a)) {
    const same = docs.filter((d) => score.get(d.id) === s);
    if (s === 0) { same.forEach((d) => out.set(d.id, 4)); continue; }
    while (tier < 3 && same.length > seats[tier]) tier++;       // 자리가 모자라면 모두 아래 등급으로
    same.forEach((d) => out.set(d.id, tier as Tier));
    if (tier < 3) seats[tier] -= same.length;
  }
  return out;
}
