import { createContext, useContext, useEffect, useState } from 'react'
import type { Doc } from './types'

export type LoadPreview = (docId: string) => Promise<string | null>
export const PreviewContext = createContext<LoadPreview>(async () => null)

/** PDF 첫 쪽 그림의 주소. 아직 없거나 만들지 못했으면 null입니다. */
export function usePreview({ id, hasPreview }: Pick<Doc, 'id' | 'hasPreview'>): string | null {
  const load = useContext(PreviewContext)
  const [loaded, setLoaded] = useState<{ id: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!hasPreview) return
    let left = false
    load(id).then((url) => {
      if (!left) setLoaded({ id, url })
    })
    return () => {
      left = true
    }
  }, [id, hasPreview, load])
  return hasPreview && loaded?.id === id ? loaded.url : null
}
