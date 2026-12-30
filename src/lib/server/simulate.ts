import 'server-only'
import { FAILURE_REASONS, type FailureReason } from '@/lib/ai/contract'

/** 실패를 흉내 내는 개발용 설정(AI_SIMULATE)입니다. 배포 환경에서는 무시합니다. (개발 계획 5-8) */
export function simulatedFailure(): FailureReason | 'ip_limit' | null {
  if (process.env.VERCEL) return null
  const value = process.env.AI_SIMULATE
  return value === 'ip_limit' ? value : (FAILURE_REASONS.find((reason) => reason === value) ?? null)
}
