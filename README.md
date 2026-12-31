<div align="center">

<img src="docs/design/logo/logo-120.png" width="96" alt="NeuralForest 로고">

# NeuralForest

**문서를 넣으면 태그가 붙고, 태그가 겹치는 문서끼리 이어지는 웹 문서 보관함**

[앱 열기](https://neuralforest.vercel.app) · [문서](docs/README.md) · [라이선스](LICENSE)

</div>

![진열 상자에 카드팩이 꽂힌 첫 화면](docs/images/shelf.png)

쌓아 둔 PDF와 마크다운 문서를 폴더 대신 주제로 찾기 위해 만들었습니다. 로그인하지 않아도 앱의 **체험해 보기**로 샘플 문서 13개를 둘러볼 수 있습니다.

## 할 수 있는 일

- **태그 자동으로 붙이기:** 문서마다 태그를 최대 3개 붙입니다. 넣을 때마다 AI(제미나이)를 쓸지 고르며, AI 없이 넣은 문서는 AI로 보내지 않습니다.
- **카드팩으로 모아 보기:** 같은 태그의 문서는 카드팩으로, 함께 쓰이는 카드팩은 상자로 묶입니다.
- **그래프로 따라가기:** 태그가 겹치는 문서를 선으로 잇고, 누른 곳부터 조금씩 펼칩니다.
- **찾고 바로 읽기:** 제목, 태그, 본문에서 찾고 앱 안에서 엽니다. PDF는 전체 화면으로도 볼 수 있습니다.
- **구글 드라이브에 보관하기:** 원본은 내 드라이브에 저장합니다. 드라이브에 있던 파일을 골라 넣을 수도 있습니다.

| 카드 | 그래프 (다크 모드) |
|---|---|
| ![통계 카드팩을 펼친 화면](docs/images/cards.png) | ![통계 팩에서 시작한 그래프](docs/images/graph.png) |

## 알아 둘 점

- PC 브라우저용입니다. 휴대폰과 태블릿 화면은 지원하지 않습니다.
- PDF와 MD 파일만, 한 번에 30개까지, 파일 하나에 100MB까지 넣을 수 있습니다.
- 지금은 허용한 이메일만 새로 가입할 수 있습니다. 체험은 누구나 할 수 있습니다.
- AI를 고르면 문서 글자의 일부가 구글 제미나이로 전송됩니다. 무료 등급에서는 구글이 그 내용을 이용하고 사람이 볼 수 있으니 **공개하면 안 되는 문서는 AI 없이 넣으세요.**

원본을 뺀 나머지 정보(뽑은 글자, 태그, 한 줄 설명, PDF 첫 쪽 그림)는 DB에 저장합니다. 자세한 내용은 앱의 [개인정보 안내](https://neuralforest.vercel.app/privacy)에 있습니다.

## 기술 구성

| 부분 | 쓰는 것 |
|---|---|
| 화면 | Next.js 16, React 19, Tailwind CSS 4, Base UI |
| 그래프, PDF | d3-force, PDF.js |
| 저장 | Neon(Postgres), 구글 드라이브 |
| 로그인, AI | 구글 OAuth, Gemini API |
| 시험, 배포 | Vitest, PGlite, Vercel |

## 직접 실행하기

Node.js 24 이상과 pnpm이 필요합니다.

```bash
git clone https://github.com/kjasonh/NeuralForest.git
cd NeuralForest
pnpm install
pnpm dev
```

http://localhost:3000 을 엽니다. 설정이 없어도 체험은 할 수 있습니다. 로그인, 저장, AI를 쓰려면 맨 위 폴더에 `.env.local`을 만들어 아래 값을 넣습니다.

| 이름 | 쓰임 |
|---|---|
| `DATABASE_URL` | Neon DB 주소 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | 구글 로그인과 드라이브 |
| `SESSION_SECRET` | 로그인 쿠키를 암호화하는 값. 32자 이상의 무작위 글자 |
| `ALLOWED_EMAILS` | 가입을 허용할 이메일. 쉼표로 구분하며, 비워 두면 아무도 새로 가입하지 못함 |
| `GEMINI_API_KEY` | AI로 태그 붙이기 |
| `GOOGLE_PICKER_KEY` | (선택) 드라이브에서 파일 고르기 |
| `GEMINI_MODEL` | (선택) 다른 제미나이 모델을 쓸 때 |

이어서 할 일은 두 가지입니다.

1. 구글 클라우드의 OAuth 클라이언트에 리디렉션 주소 `http://localhost:3000/api/auth/callback/google`을 등록하고, 같은 프로젝트에서 Drive API를 켭니다. 드라이브에서 파일을 고르려면 Picker API도 켭니다.
2. `pnpm db:apply`로 DB에 표를 만듭니다.

> `.env.local`의 값은 비밀입니다. GitHub에 올리거나 `NEXT_PUBLIC_`으로 시작하는 이름으로 바꾸지 마세요.

### 자주 쓰는 명령

| 명령 | 하는 일 |
|---|---|
| `pnpm dev` | 개발 서버 실행 |
| `pnpm test` | 시험 실행 |
| `pnpm typecheck` | 타입 검사 |
| `pnpm build` | 배포용 빌드 |
| `pnpm db:apply` | DB에 표 만들기 |

### 파일 이름 맞추기

문서를 넣기 전에 PC에 있는 PDF와 MD 파일의 이름을 한 가지 모양으로 맞출 수 있습니다. 필기 앱이 붙인 날짜와 시각, `_`, `+`, ISBN 등을 정리합니다.

```bash
node scripts/rename-files.mjs "D:\문서"           # 미리 보기 (바꾸지 않음)
node scripts/rename-files.mjs "D:\문서" --apply   # 바꾸기
node scripts/rename-files.mjs "D:\문서" --undo    # 되돌리기
```

## 폴더 구조

```
src/app/         화면과 API 주소
src/components/  화면 부품
src/lib/         태그, 카드팩, 그래프, 저장 등의 규칙과 서버 코드
db/              DB 표 정의
scripts/         DB 적용, PDF.js 파일 복사, 샘플 만들기, 파일 이름 맞추기
public/          그림과 샘플 문서
docs/            기획과 디자인 문서
```

## 라이선스

[NeuralForest License](LICENSE)를 따릅니다. MIT처럼 자유롭게 쓰고, 고치고, 배포할 수 있지만 **AI 학습에 쓰는 것은 금지합니다.**

- **할 수 있음:** 개인적·상업적 사용, 수정, 재배포. 저작권 표시와 라이선스 전문을 함께 넣어야 합니다.
- **할 수 없음:** 코드, 문서, 그림, 샘플을 AI 모델의 학습이나 미세 조정, 증류, 학습용 데이터셋에 쓰는 것.

AI 도구로 이 코드를 읽거나 고치는 것은 괜찮습니다. 사용 제한이 있으므로 엄밀한 의미의 오픈소스 라이선스는 아닙니다. 이 요약과 전문이 다르면 [LICENSE](LICENSE)를 따릅니다. 함께 쓰는 외부 라이브러리는 각자의 라이선스를 따릅니다.
