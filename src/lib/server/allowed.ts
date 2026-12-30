import 'server-only'

/**
 * 새로 가입할 수 있는 이메일인지 봅니다. 무료 한도와 저장 공간을 모두 함께 쓰므로 아무나 들이지 않습니다. (ST-10)
 * ALLOWED_EMAILS에 쉼표로 적고, 누구나 받으려면 *만 적습니다. 설정이 없으면 아무도 새로 가입하지 못합니다.
 */
export function mayJoin(email: string, verified: boolean): boolean {
  const allowed = (process.env.ALLOWED_EMAILS ?? '').split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean)
  // 주인이 확인되지 않은 이메일은 남의 주소일 수 있습니다.
  return verified && (allowed.includes('*') || allowed.includes(email.trim().toLowerCase()))
}
