import type { Tag } from '@/lib/documents/types'

/*
 * 카드 한 장에 들어갈 태그와 본문을 고릅니다. (디자인 명세서 4장, CP-06)
 */

export const CARD = { width: 232, height: 344 }

export interface Chip {
  name: string
  /** 대표 팩은 home, 태그 없음과 +2는 none */
  look: 'home' | 'none' | Tag['source']
}

const ROOM = 200
const GAP = 5
const CROWN = 15
const MORE = 34
/** 글자 폭의 어림값. 12px 글자의 한글과 영문, 양쪽 여백입니다. */
const widthOf = (name: string) => [...name].reduce((sum, c) => sum + (c.charCodeAt(0) > 255 ? 11.8 : 6.8), 18)

/** 대표 팩, 지금 연 팩, 나머지 순서로 한 줄에 들어가는 만큼 고릅니다. */
export function chipsOf(tags: Tag[], home: string | undefined, here: string | undefined): Chip[] {
  const rank = (tag: Tag) => (tag.name === home ? 0 : tag.name === here ? 1 : 2)
  const sorted = [...tags].sort((a, b) => rank(a) - rank(b))
  const chips: Chip[] = []
  let used = 0
  for (const [i, tag] of sorted.entries()) {
    const isHome = tag.name === home
    const width = widthOf(tag.name) + (isHome ? CROWN : 0) + (i > 0 ? GAP : 0)
    const left = sorted.length - i - 1
    if (i > 0 && used + width + (left > 0 ? MORE : 0) > ROOM) {
      chips.push({ name: `+${left + 1}`, look: 'none' })
      break
    }
    used += width
    chips.push({ name: tag.name, look: isHome ? 'home' : tag.source })
  }
  return chips
}

export interface Block {
  kind: 'heading' | 'item' | 'text'
  text: string
}

const MAX_BLOCKS = 10

/** MD 본문의 앞부분을 카드 폭에 맞춰 다시 흘릴 수 있게 나눕니다. 제목과 같은 첫 줄은 뺍니다. */
export function excerptBlocks(excerpt: string, title: string): Block[] {
  const blocks: Block[] = []
  let joined = false
  for (const raw of excerpt.split('\n')) {
    const line = raw.trim()
    const text = line
      .replace(/^(#+|>|[-*+]|\d+[.)])\s+/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]+/g, '')
      .replace(/\|/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!text || /^[-=:\s]+$/.test(text)) {
      joined = false
      continue
    }
    if (/^#+\s/.test(line)) {
      if (blocks.length > 0 || text !== title.trim()) blocks.push({ kind: 'heading', text })
      joined = false
    } else if (/^([-*+]|\d+[.)])\s/.test(line)) {
      blocks.push({ kind: 'item', text })
      joined = true
    } else if (joined) {
      blocks[blocks.length - 1].text += ` ${text}`
    } else {
      blocks.push({ kind: 'text', text })
      joined = true
    }
    if (blocks.length > MAX_BLOCKS) break
  }
  return blocks.slice(0, MAX_BLOCKS)
}
