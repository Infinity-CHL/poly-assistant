import { memo, useRef, useState } from 'react'
import Markdown, { type Components } from 'react-markdown'
import { verifiedHttps } from '@/shared/lib/assistant-response'
import { IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import remarkGfm from 'remark-gfm'

const relativeOrigin = 'https://app.invalid'

function safeLink(value: string) {
  if (value.startsWith('/')) {
    const relative = URL.parse(value, relativeOrigin)
    if (
      relative?.origin === relativeOrigin &&
      !relative.pathname.startsWith('//') &&
      !value.startsWith('//')
    ) {
      return relative.pathname + relative.search + relative.hash
    }
    return undefined
  }
  return verifiedHttps(value)
}

const CodeBlock: NonNullable<Components['pre']> = ({ children }) => {
  const code = useRef<HTMLPreElement>(null)
  const [status, setStatus] = useState('')
  return (
    <div className="assistant-code rounded-lg border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3">
        <span className="text-xs font-semibold text-muted-foreground">Код</span>
        <span role="status" className="ml-auto text-xs text-muted-foreground">
          {status}
        </span>
        <IconButton
          aria-label="Копировать код"
          title="Копировать код"
          onClick={async () => {
            const text = code.current?.textContent
            if (!text) return
            try {
              await navigator.clipboard.writeText(text)
              setStatus('Скопировано')
            } catch {
              setStatus('Не удалось скопировать')
            }
          }}
        >
          <Icon name={status === 'Скопировано' ? 'check' : 'copy'} />
        </IconButton>
      </div>
      <pre ref={code} tabIndex={0} aria-label="Блок кода">
        {children}
      </pre>
    </div>
  )
}

export const AssistantMarkdown = memo(function AssistantMarkdown({
  text,
}: {
  text: string
}) {
  return (
    <div className="assistant-markdown motion-reveal min-w-0 wrap-anywhere">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        disallowedElements={['img', 'input']}
        urlTransform={safeLink}
        components={{
          a: ({ href, children }) =>
            href ? (
              <a
                href={href}
                target={href.startsWith('/') ? undefined : '_blank'}
                rel="noopener noreferrer"
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          pre: CodeBlock,
          table: ({ children }) => (
            <div
              role="region"
              aria-label="Таблица"
              tabIndex={0}
              className="assistant-table overflow-x-auto rounded-lg border border-border"
            >
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
})
