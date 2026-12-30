/*
 * 화면의 코드를 다 받기 전에 로그인 확인과 문서 목록을 먼저 요청해 둡니다.
 */

declare global {
  interface Window {
    earlyLibrary?: Promise<Response | null>
  }
}

export const EARLY_LIBRARY_SCRIPT = `window.earlyLibrary=fetch('/api/me').catch(function(){return null})`

/** 먼저 보낸 요청의 답은 한 번만 씁니다. 다시 열거나 다른 화면에서 넘어왔으면 새로 요청합니다. */
export async function fetchLibrary(): Promise<Response> {
  const early = window.earlyLibrary
  delete window.earlyLibrary
  return (await early) ?? fetch('/api/me')
}
