import Markdown from 'react-markdown'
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
  const url = URL.parse(value)
  return url?.protocol === 'https:' && !url.username && !url.password
    ? url.href
    : undefined
}

export function AssistantMarkdown({ text }: { text: string }) {
  return (
    <div className="assistant-markdown min-w-0 wrap-anywhere">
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
          table: ({ children }) => (
            <div
              role="region"
              aria-label="Таблица"
              tabIndex={0}
              className="overflow-x-auto"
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
}
