# STOCKROLL 리뷰 프로필

전역 스킬 `pr-self-review`·`pr-follow-review`가 읽는다. 절차는 그쪽에 있고 여기엔 이 레포에서만 맞는 것만 둔다.
규칙 기준은 `AGENTS.md`, 품질 판단은 `code-quality`, 테스트는 `test-strategy`, 레이어는 `fsd_architect_reviewer` 에이전트.
리뷰어는 사람과 CodeRabbit(`.coderabbit.yaml`)이다. PR이 없으면 `pr-workflow`로 먼저 발행한다.

## 전역 스킬이 없는 환경

새 기기나 클라우드 세션에는 전역 스킬이 없을 수 있다. 그때는 이 순서로 한다.

- **셀프 리뷰**: 아래 검사표로 diff를 본다. 품질 문제는 코멘트로 남기지 않고 직접 고친다. 코멘트는 고른 이유와 트레이드오프에만 단다
- **받은 리뷰**: `AGENTS.md` §5의 세 갈래로 나눠 먼저 보여주고, 확인받은 뒤 고친다. 넘기는 항목에는 이유를 답글로 단다
- **계정**: 확인과 쓰기 모두 `env -u GITHUB_TOKEN gh`로 한다. 쓰기 전에 `env -u GITHUB_TOKEN gh api user --jq .login`이 `pcwadarong`인지 본다. 다르거나 `gh`가 없으면 코멘트를 달지 않고 초안만 보여준다

## 셀프 리뷰: 품질 검사표

| 분류            | 체크 항목                                                                                                                                                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FSD 레이어**  | `app → pages → widgets → features → entities → shared` 역방향 import가 없는가. feature가 도메인/생명주기 기준으로 묶였는가                                                                                                          |
| **스타일**      | SEED 컴포넌트로 되는 걸 직접 만들지 않았는가. 색·간격·radius·글자 크기가 `vars` 토큰인가(하드코딩 hex/px 없음. 예외는 아래 "무시할 제안"과 같다). 스타일이 컴포넌트 옆 `*.css.ts`에 있는가. `seed-design/` 스니펫을 손대지 않았는가 |
| **도메인 규칙** | 없는 촬영값을 추정해 채우지 않았는가. EXIF·수동·레시피 후보 출처가 구분되는가. 사진 파일이 네트워크로 나가지 않는가. 레시피 예시 사진은 `AGENTS.md` §3-1의 조건을 전부 지킬 때만 예외                                               |
| **데이터**      | Supabase 테이블 접근이 RLS(`user_id = auth.uid()`) 전제를 깨지 않는가. 스키마 변경이 `supabase/migrations/`에 있는가 (→ `db_guardian` 에이전트)                                                                                     |
| **타입 안전성** | optional chaining으로 타입만 무마하지 않았는가. 맥락상 required면 준비 계층에서 검증 후 분기해야 한다                                                                                                                               |
| **접근성**      | `getByRole`로 잡히는 시맨틱인가. 포커스 링·키보드 경로가 있는가 (→ `a11y_ux_auditor` 에이전트)                                                                                                                                      |
| **선언성**      | `useEffect` 최소화. 반복 로직이 훅/유틸로 빠졌는가                                                                                                                                                                                  |
| **죽은 코드**   | 미사용 export, 임시 로그, 참조되지 않는 상수                                                                                                                                                                                        |

## 받은 리뷰: 무시할 제안

- **포맷/스타일** — ESLint·Prettier·`lint-staged`가 이미 관리한다
- **CSS-in-JS 런타임·Tailwind·CSS Modules 도입 제안** — 스타일은 SEED + vanilla-extract로 고정이다 (AGENTS.md §2)
- **`seed-design/` 스니펫 수정 제안** — SEED CLI가 내려받는 파일이라 고치면 업그레이드 diff가 꼬인다
- **하드코딩 hex/px 도입** — `@seed-design/css/vars` 토큰을 써야 한다. 예외는 원본 색 값(`src/shared/config/palette.ts`), 선 두께 `1px`·`2px`, `entities/frame`의 캔버스 상수다 (AGENTS.md §2, `code-quality`)
- **없는 촬영값을 계산해 채우자는 제안**(크롭 배율로 35mm 환산 등) — 추정값은 표시하지 않는 게 도메인 규칙이다 (AGENTS.md §3)
- **`div` 래퍼 추가** — 시맨틱 HTML을 쓰라는 게 컨벤션이다
- **테스트를 구조에 결합시키는 제안** — 클래스명·DOM 중첩 단정은 금지 (`test-strategy`)
- **불필요한 메모이제이션** — 오버엔지니어링·과도한 훅 사용 지양

## 받은 리뷰: 꼭 반영할 것

- 널 체크 누락, optional chaining으로 타입만 무마한 자리
- FSD 레이어 역방향 import
- RLS 누락·`user_id` 조건 없는 테이블 접근, 사진 파일이 네트워크로 나가는 경로. 레시피 예시 사진은 `AGENTS.md` §3-1의 조건을 전부 지킬 때만 예외이고, 하나라도 어기면 반영한다
- 접근성: 역할 없는 인터랙티브 요소, 포커스 트랩 누락, 키보드 경로 부재
- 타임존 의존 로직 (로컬 KST / CI UTC 차이로 CI에서만 깨진다)

## 검증

```bash
pnpm run check-types && pnpm run lint && pnpm run test
```

캔버스 렌더링·파일 저장·PWA 설치처럼 Node 테스트로 못 잡는 계약을 건드렸으면 `pnpm dev`로 띄워 실제 브라우저에서 사진 한 장을 열어 저장까지 확인한다.

타임존 관련 지적을 반영했으면 CI 패리티까지:

```bash
TZ=UTC pnpm run test
```

## 커밋

커밋은 `pr-workflow` 스킬의 허용 타입 표를 따르고 `pnpm commit`으로 한다.
