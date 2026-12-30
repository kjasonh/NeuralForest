import 'server-only'
import { neon } from '@neondatabase/serverless'

/**
 * SQL 한 문장을 실행합니다. 값은 반드시 params로 넘깁니다.
 * inLine을 주면 같은 값을 준 문장끼리 한 번에 하나씩 실행합니다. 한도를 재고 저장하는 문장은
 * 동시에 실행하면 서로를 보지 못해 한도를 넘길 수 있습니다.
 */
export type Query = <Row = Record<string, unknown>>(text: string, params?: unknown[], inLine?: string) => Promise<Row[]>

let connected: Query | null = null

export function database(): Query {
  if (!connected) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    const sql = neon(url)
    connected = async <Row>(text: string, params: unknown[] = [], inLine?: string) => {
      if (inLine === undefined) return (await sql.query(text, params)) as Row[]
      // 앞 문장이 끝나기를 기다린 뒤에, 그 결과가 보이는 새 문장으로 재고 저장합니다.
      const [, rows] = await sql.transaction([
        sql.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [inLine]),
        sql.query(text, params),
      ])
      return rows as Row[]
    }
  }
  return connected
}
