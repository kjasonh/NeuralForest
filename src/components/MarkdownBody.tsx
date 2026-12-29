import ReactMarkdown from 'react-markdown'

export function MarkdownBody({ source }: { source: string }) {
  return (
    <ReactMarkdown
      skipHtml
      components={{
        h1: ({ children }) => <h1 className="mt-8 mb-4 text-2xl font-bold">{children}</h1>,
        h2: ({ children }) => <h2 className="mt-8 mb-3 text-lg font-semibold">{children}</h2>,
        h3: ({ children }) => <h3 className="mt-6 mb-2 text-base font-semibold">{children}</h3>,
        p: ({ children }) => <p className="my-3 text-base leading-[1.8]">{children}</p>,
        ul: ({ children }) => (
          <ul className="my-3 list-disc space-y-1.5 pl-5 marker:text-mauve">{children}</ul>
        ),
        ol: ({ children }) => (
          <ol className="my-3 list-decimal space-y-1.5 pl-5 marker:text-mauve">{children}</ol>
        ),
        li: ({ children }) => <li className="text-base leading-[1.7]">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
        blockquote: ({ children }) => (
          <blockquote className="my-3 border-l-2 border-mauve pl-4 text-sub">{children}</blockquote>
        ),
        pre: ({ children }) => (
          <pre className="thin-scroll my-3 overflow-x-auto rounded-md bg-hover p-4 text-sm">{children}</pre>
        ),
        img: ({ alt }) => <span className="text-sub">{alt}</span>,
        a: ({ children }) => <span className="underline">{children}</span>,
      }}
    >
      {source}
    </ReactMarkdown>
  )
}
