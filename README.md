# media-editor

Clipboard Share 의 `FileEditSheet` 가 iframe 으로 여는 사진·영상·사인·글(txt, md, csv) 편집기. 모든 처리는 브라우저 안에서만 한다. cbEdit v1 규약(hwp-editor 와 동일).

- iframe 주소: `/?embed=cs&theme=dark|light&tool=photo|video|sign|text&device=phone|desktop&lang=ko|en`
- 개발: `npm i && npm run dev` / 테스트: `npm test` / 빌드: `npm run build` (dist 에 출력, 한도 검사 포함)
- 배포: `.github/workflows/deploy.yml` (Cloudflare Pages `media-editor`)
- 편집기가 방에 보내는 요청(답은 `<이벤트>Result`): `saveRequest`(만든 결과 올리기), `shareText`(글자), `canShareFrame`(프레임을 받을 수 있는 방 화면인지), `shareFrame {name, bytes}`(영상 프레임 PNG)
