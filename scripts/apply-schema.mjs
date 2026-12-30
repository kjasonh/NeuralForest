/*
 * db/schema.sql을 DATABASE_URL의 DB에 적용한다. 표가 이미 있으면 그대로 둔다.
 * 실행: pnpm db:apply
 */
import { readFile } from 'node:fs/promises'
import { neon } from '@neondatabase/serverless'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL이 없습니다')
const sql = neon(url)
const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
const statements = schema
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean)
await sql.transaction(statements.map((statement) => sql.query(statement)))
const tables = await sql.query("select table_name from information_schema.tables where table_schema = 'public' order by 1")
console.log(tables.map((t) => t.table_name).join(', '))
