import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'

export const metadata: Metadata = {
  title: '개인정보 안내 - NeuralForest',
  description: 'NeuralForest가 무엇을, 왜, 언제까지 저장하는지 알려 드립니다.',
}

// 저장하는 것이 바뀌면 이 표와 날짜를 함께 고칩니다.
const UPDATED = '2026년 12월 30일'
const STORED: [what: string, why: string, where: string][] = [
  ['구글 계정 번호, 이메일', '로그인한 사람을 구분하고, 지금 쓰는 계정을 보여 주려고', '서버(DB)'],
  ['문서의 제목, 형식, 쪽수, 넣은 시각, 파일의 고유값', '목록을 보여 주고, 같은 파일을 다시 넣지 않게 하려고', '서버(DB)'],
  ['문서에서 뽑은 글자 전체', '본문에서 찾고, MD 문서를 보여 주려고', '서버(DB)'],
  ['태그, 한 줄 설명, PDF 첫 쪽 그림, 카드팩의 묶음과 이름과 색, 카드 등급', '카드와 그래프를 보여 주려고', '서버(DB)'],
  ['하루 동안 AI와 본문 검색을 쓴 횟수', '한 사람이 한도를 모두 쓰지 않게 하려고', '서버(DB)'],
  ['원본 파일', '다른 PC에서도 열 수 있게 하려고', '내 구글 드라이브'],
]

export default function PrivacyPage() {
  return (
    <div className="thin-scroll h-full overflow-y-auto bg-bg">
      <main className="mx-auto max-w-[720px] px-6 py-14 text-[15px] leading-[1.75] text-text">
        <Link href="/" className="text-[13px] text-accent-text underline underline-offset-4">
          NeuralForest로 돌아가기
        </Link>
        <h1 className="mt-6 text-[30px] leading-tight font-bold">개인정보 안내</h1>
        <p className="mt-2 text-[13px] text-sub">{UPDATED}부터 적용합니다.</p>

        <Section title="무엇을, 왜 저장하나요">
          <p>로그인하고 문서를 넣으면 아래의 것을 저장합니다. 이 밖의 목적으로는 쓰지 않습니다.</p>
          <div className="overflow-x-auto">
            <table className="mt-3 w-full border-collapse text-left text-[13px] leading-relaxed">
              <thead>
                <tr className="border-b border-line text-sub">
                  <th scope="col" className="py-2 pr-4 font-semibold">저장하는 것</th>
                  <th scope="col" className="py-2 pr-4 font-semibold">쓰는 까닭</th>
                  <th scope="col" className="py-2 font-semibold whitespace-nowrap">저장하는 곳</th>
                </tr>
              </thead>
              <tbody>
                {STORED.map(([what, why, where]) => (
                  <tr key={what} className="border-b border-line align-top">
                    <td className="py-2.5 pr-4">{what}</td>
                    <td className="py-2.5 pr-4 text-sub">{why}</td>
                    <td className="py-2.5 whitespace-nowrap text-sub">{where}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="언제까지 저장하나요">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <b>문서를 지우면</b> 그 문서의 글자, 태그, 한 줄 설명, 첫 쪽 그림을 서버에서 바로 지웁니다. 내 구글
              드라이브의 원본은 그대로 두고, 앱이 올린 원본만, 지울 때 직접 고른 경우에 휴지통으로 옮깁니다.
            </li>
            <li>
              <b>계정을 지우면</b> 서버에 있는 그 계정의 기록을 모두 바로 지웁니다. 드라이브의 원본은 내 것이므로 그대로
              둡니다.
            </li>
            <li>지우지 않으면 계정이 있는 동안 저장합니다. 두 가지 모두 앱 안에서 직접 할 수 있습니다.</li>
            <li>DB 서비스가 장애에 대비해 두는 복구용 기록에는 지운 뒤에도 짧은 기간 남을 수 있습니다.</li>
          </ul>
        </Section>

        <Section title="문서 내용이 AI로 가나요">
          <p>
            <b>AI로 태그 붙이기</b>를 고른 문서만 갑니다. 문서마다 앞부분과 차례, 소개글에서 고른 4천 자까지와 지금 쓰는 태그 이름이 구글 제미나이로
            전송됩니다. 무료 버전이라 구글이 제품을 개선하는 데 쓰고, 사람이 읽을 수도 있습니다. 미공개 논문, 개인정보,
            비밀 자료는 <b>AI 없이 넣기</b>를 고르세요. 그러면 제미나이로 아무것도 보내지 않습니다.
          </p>
        </Section>

        <Section title="구글 드라이브 권한은 어디까지인가요">
          <p>
            이 앱이 만든 파일과, 구글의 파일 선택 창에서 내가 직접 고른 파일만 다룰 수 있는 권한(drive.file)만 받습니다. 드라이브의
            다른 파일은 볼 수 없습니다. 고른 파일은 옮기거나 고치거나 지우지 않습니다. 원본은
            브라우저와 드라이브가 직접 주고받아 우리 서버를 거치지 않습니다. 권한은{' '}
            <Out href="https://myaccount.google.com/connections">구글 계정의 연결 설정</Out>에서 언제든 거둘 수 있습니다.
          </p>
        </Section>

        <Section title="어떤 회사의 서비스를 쓰나요">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Vercel: 앱과 서버 기능을 실행합니다. 접속한 IP 주소와 시각 같은 접속 기록이 남을 수 있습니다.</li>
            <li>Neon: 위 표에서 서버(DB)라고 적은 것을 저장합니다. 싱가포르에 있습니다.</li>
            <li>구글: 로그인, 드라이브, 파일 선택 창, 제미나이, 화면의 글꼴을 제공합니다.</li>
          </ul>
          <p className="mt-3">광고나 방문 분석 도구는 쓰지 않고, 저장한 것을 팔거나 다른 곳에 넘기지 않습니다.</p>
        </Section>

        <Section title="브라우저에는 무엇이 남나요">
          <p>
            로그인을 기억하는 쿠키(구글 프로필 사진의 주소도 여기에만 담습니다), 드라이브 연결을 이어 가는 암호화된 쿠키, 화면 색 설정, PDF 첫 쪽 그림이 남습니다. 쿠키와
            그림은 로그아웃하면 지웁니다.
          </p>
        </Section>

        <Section title="로그인하지 않고 체험할 때">
          <p>넣은 문서는 브라우저 안에서만 쓰고 어디에도 보내거나 저장하지 않습니다. 새로고침하면 사라집니다.</p>
        </Section>

        <Section title="이용할 수 있는 나이와 문의">
          <p>
            구글 제미나이 API의 약관에 따라 만 18세 이상만 사용할 수 있습니다. 궁금한 점이나 요청은{' '}
            <Out href="https://github.com/kjasonh/NeuralForest/issues">GitHub의 문의 게시판</Out>에 남겨 주세요. 누구나 볼 수
            있는 곳이니 개인정보는 적지 마세요.
          </p>
        </Section>
      </main>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-2 text-[18px] font-bold">{title}</h2>
      {children}
    </section>
  )
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-accent-text underline underline-offset-4">
    {children}
  </a>
)
