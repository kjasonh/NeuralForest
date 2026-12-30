import 'server-only'

/*
 * 유럽경제지역(EU 밖에 있는 회원국 영토 포함), 스위스, 영국에서는
 * 제미나이 무료 버전을 제공할 수 없습니다. (PRD 9-1)
 */
const BLOCKED = new Set(
  (
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE ' +
    'AX GF GP MF MQ RE YT IS LI NO CH GB'
  ).split(' '),
)

/** 지역은 Vercel이 붙인 값으로 판단합니다. 배포 환경에서 알 수 없으면 막습니다. */
export function isRegionAllowed(headers: Headers): boolean {
  const country = headers.get('x-vercel-ip-country')
  return country ? !BLOCKED.has(country.toUpperCase()) : !process.env.VERCEL
}
