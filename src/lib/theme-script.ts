/**
 * 첫 화면을 그리기 전에 실행하는 코드입니다. (OP-02)
 * 고른 모드가 있으면 그 모드로, 없으면 PC의 시스템 설정으로 엽니다.
 */
export const INITIAL_THEME_SCRIPT = `(function(){var t=null;try{t=localStorage.getItem('theme')}catch(e){}if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.classList.toggle('dark',t==='dark')})()`
