import type { ReactNode } from 'react'
import type { Options } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkMath from 'remark-math'

export default function MarkdownMath({ render }: {
  render: (options: Pick<Options, 'remarkPlugins' | 'rehypePlugins'>) => ReactNode
}) {
  return render({
    remarkPlugins: [remarkMath],
    rehypePlugins: [[rehypeKatex, { output: 'mathml', trust: false, maxExpand: 200, maxSize: 10 }]],
  })
}
