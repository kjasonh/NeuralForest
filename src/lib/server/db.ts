import 'server-only'
import { neon } from '@neondatabase/serverless'

/** SQL 한 문장을 실행합니다. 값은 반드시 params로 넘깁니다. */
export type Query = <Row = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<Row[]>

let connected: Query | null = null

export function database(): Query {
  if (!connected) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    const sql = neon(url)
    connected = async <Row>(text: string, params: unknown[] = []) => (await sql.query(text, params)) as Row[]
  }
  return connected
}
