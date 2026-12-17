# 확인 방법

자동 테스트(`pnpm test`)가 닿지 않는 것을 어떻게 확인하는지 적는다. 규칙은 [AGENTS.md](../AGENTS.md) §4에 있고, 여기는 **실제로 통했던 절차**다. 확인하지 못한 것은 PR의 Test plan에 "미실행"으로 적는다.

| 확인할 것                              | 방법                                                |
| -------------------------------------- | --------------------------------------------------- |
| 순수 계산(레이아웃·포맷·필터·정렬)     | `pnpm test` (`TZ=UTC`로 한 번 더)                   |
| 로그인해야 보이는 화면(장비·레시피)    | §1 로컬 D1 + 시험용 세션                            |
| 편집기에서 사진 열기·미리보기·내보내기 | §2 샘플 파일을 입력에 넣기                          |
| 마이그레이션                           | §3 로컬 D1                                          |
| 계정끼리 기록·사진이 안 보이는지       | `pnpm test` (`worker/api.test.ts`, 실제 D1·R2 엔진) |
| PR 하나만 따로 검사                    | §4 `git archive`                                    |
| iOS Safari·설치한 PWA·실제 다운로드    | 자동화로 볼 수 없다. 사용자에게 부탁한다            |

## 1. Google 없이 로그인한 화면 보기

Google 로그인은 자동화 브라우저에서 통과할 수 없다. 대신 **로컬 D1에 시험용 계정과 세션을 넣고** 그 쿠키로 연다. 가짜 응답이 아니라 실제 Worker·D1·R2 엔진이라 저장·삭제·사진까지 본다. 실제 데이터와 떨어뜨리려고 `--persist-to`로 따로 둔다.

```bash
D=$(mktemp -d); pnpm build
pnpm exec wrangler d1 migrations apply stockroll --local --persist-to $D

node --input-type=module -e "
import { createHmac } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const now = new Date().toISOString(), later = new Date(Date.now() + 864e5).toISOString();
writeFileSync('$D/seed.sql', \`insert into \"user\" values ('u1','Test','test@example.com',1,null,'\${now}','\${now}');
insert into \"session\" values ('s1','\${later}','tok','\${now}','\${now}',null,null,'u1');\`);
const sig = createHmac('sha256', 'local-e2e-secret-not-used-anywhere-else').update('tok').digest('base64');
console.log('better-auth.session_token=' + encodeURIComponent('tok.' + sig));"
pnpm exec wrangler d1 execute stockroll --local --persist-to $D --file $D/seed.sql

pnpm exec wrangler dev --local-upstream localhost:8787 --upstream-protocol http --persist-to $D \
  --var BETTER_AUTH_SECRET:local-e2e-secret-not-used-anywhere-else \
  GOOGLE_CLIENT_ID:fake GOOGLE_CLIENT_SECRET:fake
```

`http://localhost:8787`을 열고 콘솔에서 `document.cookie = '<출력된 쿠키>; path=/'`를 실행한 뒤 새로고침한다. 두 계정이 서로 안 보이는지는 `worker/api.test.ts`가 확인한다.

> **이 방법으로 알 수 없는 것**: Google 로그인 왕복, 배포된 D1·R2, 실기기. 쿠키 이름도 다르다 — https에서는 `__Secure-`가 앞에 붙는다.

### 자동화 브라우저의 함정

| 증상                                        | 원인                                                   | 대신                                                                   |
| ------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------- |
| 스크린샷이 시간 초과되거나 "not painted"    | 백그라운드 탭은 화면을 그리지 않는다                   | 새 탭을 열어 다시 시도하고, 안 되면 DOM 측정값으로 보고한다            |
| `element.focus()` 뒤에도 `:focus`가 안 맞음 | 창에 포커스가 없으면 `:focus` 선택자가 매치되지 않는다 | 같은 규칙을 속성 선택자로 바꾼 임시 `<style>`로 규칙의 우선순위만 본다 |
| 연달아 `click()`한 결과가 이상함            | 같은 틱의 두 번째 클릭이 이전 렌더의 상태를 본다       | 클릭 사이에 기다리거나, 상태 갱신을 함수형(`set(prev => …)`)으로 쓴다  |
| SEED Select를 열어 값을 고르기 어려움       | 포털로 뜨는 목록이라 클릭 순서가 까다롭다              | 계산은 단위 테스트로, 화면은 사용자에게 부탁한다                       |

## 2. 편집기에 사진 넣기

사진은 저장소에 없다(커밋 금지, `AGENTS.md` §4). **각자 가진 사진을 `samples/`(gitignore)에 넣고** 쓴다. dev 서버가 그 폴더를 그대로 내려준다. 아래 세 종류가 있어야 경로가 다 확인된다 — 파일 이름은 예시다.

| 종류                         | 왜 필요한가                                          | 예시 이름       |
| ---------------------------- | ---------------------------------------------------- | --------------- |
| 카메라 원본 JPEG             | EXIF가 전부 있는 기본 경로                           | `fuji.jpg`      |
| Lightroom에서 내보낸 큰 파일 | EXIF가 파일 뒤쪽에 있어 앞부분만 읽으면 빈 값이 된다 | `lightroom.jpg` |
| 현상소 필름 스캔             | Make/Model이 스캐너라 카메라로 쓰면 안 된다          | `film-scen.jpg` |

사진이 없으면 편집기 화면 확인은 "미실행"으로 적는다. EXIF 없는 파일 경로만 볼 때는 캔버스로 만든 이미지로도 된다(`canvas.toBlob`).

```js
const input = document.querySelector('input[type=file]');
const dt = new DataTransfer();
for (const name of ['fuji.jpg', 'film-scen.jpg']) {
  dt.items.add(
    new File([await (await fetch('/samples/' + name)).blob()], name, { type: 'image/jpeg' }),
  );
}
input.files = dt.files;
input.dispatchEvent(new Event('change', { bubbles: true }));
```

- 내보내기는 실제로 파일을 쓰지 않게 `URL.createObjectURL`과 `a.click`을 가로채 세기만 한다.
- 폰 폭은 탭을 393px로 줄여 본다. **iOS 하단 바·키보드·safe-area는 재현되지 않는다.**

## 3. 마이그레이션을 로컬 D1에서 돌리기

`pnpm run deploy`가 실제 D1에 적용하므로 그 전에 로컬에서 돌려 본다. `worker/api.test.ts`가 첫 마이그레이션을 실제 D1 엔진에 올려 시험한다. **새 파일을 더하면 그 시험도 전부 순서대로 적용하게 고친다.**

```bash
D=$(mktemp -d)
# 1) 새 파일을 잠시 빼고 적용 → 2) 기존 데이터를 흉내 낸 행을 경계 조합까지 넣기 → 3) 새 파일을 되돌리고 다시 적용
pnpm exec wrangler d1 migrations apply stockroll --local --persist-to $D
pnpm exec wrangler d1 execute stockroll --local --persist-to $D --command "select …"
```

- **기존 행을 바꾸는 `update`는 조합별 샘플을 넣고 본다.** 예전에 상태·소유를 합칠 때 "대여 + 수리 중"이 덮어써져 되돌릴 수 없게 되는 걸 리뷰에서야 잡았다.
- SQLite는 `alter table`로 제약을 바꿀 수 없다. 표를 새로 만들어 옮겨야 하고, 그때 다른 표의 `on delete cascade`가 행을 지우지 않는지 본다.

## 4. PR 하나만 따로 검사하기

스택으로 쌓인 브랜치나 다른 에이전트가 만든 브랜치는, 작업 디렉터리를 건드리지 않고 그 커밋만 꺼내 검사한다.

```bash
tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT
git archive origin/<브랜치> | tar -x -C "$tmpdir"

# 의존성이 그대로면 지금 것을 빌려 쓰고, 바뀌었으면 그 커밋의 lockfile로 설치한다
if git diff --quiet HEAD origin/<브랜치> -- package.json pnpm-lock.yaml; then
  ln -s "$PWD/node_modules" "$tmpdir/node_modules"
else
  (cd "$tmpdir" && pnpm install --frozen-lockfile)
fi
(cd "$tmpdir" && pnpm check-types && pnpm lint && pnpm test && pnpm build)
```

`node_modules`를 빌려 쓰면 빠르지만, `package.json`이나 `pnpm-lock.yaml`이 다른 커밋을 지금 의존성으로 검사하게 된다. 그 경우엔 통과해도 의미가 없다.

## 5. 실기기에서만 확인되는 것

지금까지 자동화로 확인하지 못해 사용자가 직접 본 것, 또는 아직 못 본 것.

| 항목                                                 | 상태                                                                                                                                 |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| iOS "사진 찍기"로 찍은 파일에 촬영 정보가 없음       | 사용자가 확인(보관함에서 고르면 있음). 같은 보고가 WebKit 버그 207088 댓글에 있다. "사진 찍기" 항목이 항상 표시되는 것은 버그 236981 |
| 편집기 하단이 Safari 바 뒤로 비치는지                | 미확인                                                                                                                               |
| 키보드가 올라왔을 때 입력칸이 미리보기에 안 가리는지 | 미확인                                                                                                                               |
| "사진 찍기" 안내 문구가 실제로 뜨는지                | 미확인(파일 수정 시각이 방금으로 오는지에 달렸다)                                                                                    |
| 여러 파일 다운로드 허용 창, 디스크에 실제로 쓰임     | 미확인                                                                                                                               |
| 링크 미리보기(카카오톡·iMessage)                     | 미확인. 이미지·태그가 프로덕션에 있는 것까지만 확인                                                                                  |

## 6. 호스팅 응답 확인하기

SPA 폴백과 캐시 헤더는 에러 없이 틀린다. 없는 청크에 HTML이 200으로 오거나 `sw.js`가 캐시돼도 화면은 그대로 뜬다. 응답 헤더로 확인한다.

로컬이면 **다른 터미널에서** `pnpm build && pnpm exec wrangler dev`를 먼저 켜 둔다(`http://localhost:8787`). 서버가 포그라운드로 떠 있어서 같은 터미널에서는 아래 curl까지 가지 않는다. 실제 배포면 `BASE`만 바꾼다.

```bash
BASE=http://localhost:8787
JS=$(ls dist/assets | grep -E '^index-.*\.js$' | head -1)
h() { echo "### $*"; curl -sI "$@" | grep -i -E '^HTTP|^content-type|^cache-control|^location'; }

h $BASE/                                                       # 200 html, no-cache
h -H 'Sec-Fetch-Mode: navigate' $BASE/recipes/abc              # 200 html, no-cache (새로고침)
h $BASE/recipes/abc                                            # 200 html, no-cache (크롤러)
h $BASE/assets/nope.js                                         # 404
h -H 'Sec-Fetch-Mode: no-cors' -H 'Sec-Fetch-Dest: script' $BASE/assets/nope.js   # 404
h -H 'Sec-Fetch-Mode: navigate' $BASE/assets/nope.js           # 404 (주소창으로 열어도)
h $BASE/sw.js                                                  # 200, no-cache
h $BASE/manifest.webmanifest                                   # 200, no-cache
h $BASE/assets/$JS                                             # 200, max-age=31536000, immutable
```

실제 배포에서는 `JS`를 `curl -s $BASE/ | grep -o 'index-[^"]*\.js'`로 구한다. 위 명령이 앞에 `assets/`를 붙이므로 파일 이름만 뽑는다. 로컬 `dist`의 해시는 배포된 것과 다를 수 있다.

> 새 배포 흐름(#32)을 로컬에서 보려면 브라우저로 `wrangler dev`를 연다. 그다음 `src/app/main.tsx`에 `document.documentElement.dataset.build = 'B'` 같은 표시를 **임시로** 넣고 `pnpm exec vite build`로 다시 빌드한다. `wrangler dev`는 바뀐 `dist`를 재시작 없이 내보낸다. 이제 앱 안에서 화면을 옮겨 `<html data-build>`가 바뀌는지 본다. 표시는 커밋 전에 지운다. 표시 없이 다시 빌드하면 해시가 같아 새 배포로 보이지 않는다.
