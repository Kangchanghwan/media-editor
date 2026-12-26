// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { renderMd, safeHref } from '../src/text/md'
const html = (s: string) => (renderMd(s).firstElementChild as HTMLElement).innerHTML.replace(/ data-[a-z]+="[^"]*"/g, '')
const el = (s: string) => renderMd(s)

describe('md 서식 보기', () => {
  it('기본 서식', () => {
    expect(html('# 제목 `a`')).toBe('<h1>제목 <code>a</code></h1>')
    expect(html('제목\n===')).toBe('<h1>제목</h1>')
    expect(html('**굵게** *기울임* ~~취소~~ \\*별\\* &amp;')).toBe('<p><strong>굵게</strong> <em>기울임</em> <del>취소</del> *별* &amp;</p>')
    expect(html('3. 셋\n4. 넷\n   - 안쪽')).toBe('<ol start="3"><li><p>셋</p></li><li><p>넷</p><ul><li><p>안쪽</p></li></ul></li></ol>')
    expect(html('> 하나\n> 둘')).toBe('<blockquote><p>하나<br>둘</p></blockquote>')
    expect(html('한 줄\r\n두 줄')).toBe('<p>한 줄<br>두 줄</p>')
    expect(el('- [x] 끝\n- [ ] 할').querySelectorAll('.md-check.on')).toHaveLength(1)
  })
  it('코드 안의 기호는 그대로', () => {
    expect(el('```js\nconst a = "**b**"\n\n  <i>\n```').querySelector('pre code')!.textContent).toBe('const a = "**b**"\n\n  <i>')
    expect(el('> ```\n> a\n> b\n> ```').querySelector('pre code')!.textContent).toBe('a\nb')
  })
  it('표: 빈 칸과 정렬', () => {
    const rows = [...el('|a|b|c|\n|:-|:-:|-:|\n|1||3|\n|x \\| y|2|').querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent))
    expect(rows).toEqual([['a', 'b', 'c'], ['1', '', '3'], ['x | y', '2']])
    expect(html('|a|\n|-|\n|`x\\|y`|')).toContain('<code>x|y</code>')
    expect(html('a|b\n-|-:\n1|2')).toContain('text-align: right')
  })
  it('주소 없는 대괄호와 범위 표기는 글자로 남는다', () => {
    expect(html('[중요] 공지 [a][b]')).toBe('<p>[중요] 공지 [a][b]</p>')
    expect(html('10:00~11:00, 3~5일')).toBe('<p>10:00~11:00, 3~5일</p>')
    expect(html('[문서][d]\n\n[d]: https://a.b/c')).toContain('href="https://a.b/c"')
  })
  it('링크로 쓰지 않은 "[이름]: 값" 줄은 사라지지 않는다', () => {
    expect(el('[비고]: 없음').textContent).toBe('[비고]: 없음')
    expect(el('- [메모]: 완료\n\n다음').textContent).toBe('[메모]: 완료다음')
    expect(el('[링크]: 단어 "제목 텍스트"').textContent).toBe('[링크]: 단어 "제목 텍스트"')
    expect(el('본문[^1]\n\n[^1]: 각주').textContent).toBe('본문[^1][^1]: 각주')
    expect(html('[참고]: https://a.b/')).toContain('[참고]: <a href="https://a.b/"')
    expect(el('[글][d] [d][] [d]\n\n[d]: https://a.b').textContent).toBe('글 d d')
    expect(el('<?php echo 1 ?> 안녕').textContent).toContain('안녕')
  })
  it('항목이 아주 많아도 넘치지 않는다', () => {
    expect(el('- a\n'.repeat(150000)).querySelector('ul')!.childNodes.length).toBe(150000)
    expect(el('**가** *나* `다`\n'.repeat(12000)).querySelectorAll('strong')).toHaveLength(12000)
    const long = '가나다 '.repeat(50000)
    expect(el(long).textContent!.trim() === long.trim()).toBe(true)
  }, 60000)
  it('위험한 내용은 실행되는 요소로 만들지 않는다', () => {
    const d = el('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n글 <b onclick=x>굵</b>\n\n[a](javascript:alert(1)) [b](data:text/html,x) [c](JaVaScRiPt:x) [d](java&#115;cript:x) <javascript:alert(1)>\n\n![p](https://evil.example/x.png) ![q](javascript:x)')
    expect(d.querySelectorAll('script, img, iframe, b, svg, [onclick], [onerror]')).toHaveLength(0)
    expect([...d.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['https://evil.example/x.png'])
    expect(d.textContent).toContain('<script>alert(1)</script>')
    for (const u of ['javascript:x', ' javascript:x', 'data:x', 'vbscript:x', 'file:///etc', '//evil', 'x.html']) expect(safeHref(u)).toBeNull()
    expect(safeHref('www.a.kr')).toBe('https://www.a.kr'); expect(safeHref('a@b.kr')).toBe('mailto:a@b.kr')
  })
  it('문서 정보와 빈 글, 아주 깊은 중첩', () => {
    expect(el('---\ntitle: 제목\n---\n본문').querySelector('.md-meta')!.textContent).toBe('title: 제목')
    expect(el('---\n\n글').querySelector('hr')).toBeTruthy()
    expect(el('').textContent).not.toBe('')
    expect(el('>'.repeat(3000) + ' 끝').textContent).toContain('끝')
  })
})
