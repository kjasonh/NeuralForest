import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { MarkdownBody } from './MarkdownBody'

it('MD 안의 HTML을 실행하지 않는다 (FD-05)', () => {
  const html = renderToStaticMarkup(
    <MarkdownBody
      source={'앞 <img src=x onerror="alert(1)"> 뒤\n\n<script>alert(1)</script>\n\n[링크](javascript:alert(1))'}
    />,
  )
  expect(html).toContain('앞')
  expect(html).not.toMatch(/<script|<img|onerror|javascript:/)
})
