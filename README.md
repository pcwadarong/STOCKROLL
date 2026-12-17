# stockroll.vercel.app → stockroll.app

예전 주소로 온 사람을 새 주소의 같은 화면으로 넘긴다. 앱 코드는 `main`에 있고, 이 브랜치는 `main`에 머지하지 않는다.

- `vercel.json`: `/sw.js`를 뺀 모든 주소를 넘긴다
- `public/sw.js`: 브라우저에 저장된 예전 앱을 지운다. 없으면 와 본 적 있는 사람은 서버에 묻지 않고 예전 앱을 계속 본다

Vercel의 배포 브랜치는 이 브랜치여야 한다. `main`으로 두면 API가 없는 새 앱이 예전 주소에 올라간다.
