# 문서 안내

문서끼리 내용이 다르면 **PRD를 따른다.** 단, 카드팩, 카드, 그래프의 모양은 카드팩 디자인 명세서를 먼저 따른다.

## 기획 (`planning/`)

| 문서 | 내용 |
|---|---|
| [mvp-prd.md](planning/mvp-prd.md) | 요구사항, 저장 구조, 출시 점검표. 기준이 되는 문서 |
| [development-phases.md](planning/development-phases.md) | 8단계 작업 순서와 진행 상태 |
| [mvp-plan.md](planning/mvp-plan.md) | PRD보다 먼저 쓴 기획서 |

## 디자인 (`design/`)

| 문서 | 내용 |
|---|---|
| [card-pack-spec.md](design/card-pack-spec.md) | 카드팩, 카드, 그래프의 디자인과 계산 규칙 |
| [card-pack-decisions.md](design/card-pack-decisions.md) | 카드팩 디자인에서 정한 것과 이유 |
| [card-pack-prototype.html](design/card-pack-prototype.html) | 눌러 보는 시제품. 일부는 지금 앱과 다르다 |
| [card-pack-report.html](design/card-pack-report.html) | 카드팩 디자인 보고용 문서 |
| [pack-cover-spec.html](design/pack-cover/pack-cover-spec.html) | 카드팩 표지 명세서. 원본 그림과 코드는 `pack-cover/source/` |
| [pack-cover-decisions.md](design/pack-cover/pack-cover-decisions.md) | 카드팩 표지에서 정한 것 |
| [screen-design.pdf](design/screen-design.pdf) | 카드팩을 넣기 전의 화면 기획 |
| [logo/](design/logo) | 로고 원본 |

## 그 밖

- `archive/`: 고치기 전의 문서. 파일 이름 끝의 날짜가 그 판의 날짜다.
- `images/`: 저장소 첫 화면(README)에 쓰는 그림.

## 파일 이름 규칙

- 영어 소문자와 숫자를 쓰고 단어는 `-`로 잇는다. 예: `card-pack-spec.md`
- 폴더로 알 수 있는 말(서비스 이름 등)은 파일 이름에 넣지 않는다.
- 보관하는 옛 문서는 끝에 날짜를 붙인다. 예: `mvp-prd-2026-12-30.md`
- `README.md`만 대문자로 쓴다.
