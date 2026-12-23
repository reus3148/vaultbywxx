# KaTeX 0.19.1

수식(`$…$`, `$$…$$`)을 그리는 데 씁니다(`js/md.js`의 `mathRun`). 수식이 든 글을 처음 열 때에만 받습니다.

- 출처: npm의 `katex@0.19.1` (`dist/katex.min.js`, `dist/katex.min.css`, `dist/fonts/*.woff2`). 고치지 않고 그대로 넣었습니다
- 꾸러미 무결성: `sha512-jG8uKntjSEcm2EpQOh0XturpPuuC9r3Sq5HLHdsFdWZT27E672SF19QEi+of0/YeOy15lDgRhKvr5614uRrEfA==`
- 글꼴은 woff2만 넣었습니다(CSS에 적힌 woff·ttf는 woff2를 못 읽는 브라우저에서만 찾습니다)
- 라이선스: MIT (`LICENSE`)

판을 올릴 때는 세 가지를 새 판의 것으로 바꾸고 `js/md.js`의 `KATEX_V`를 고칩니다.
