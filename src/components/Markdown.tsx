import ReactMarkdown from "react-markdown";

/** Renders an analysis written in Markdown with the app's styles. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-3 text-sm leading-relaxed text-fg">
      <ReactMarkdown
        components={{
          h1: (p) => <h2 className="mt-2 text-lg font-semibold text-gold-strong" {...p} />,
          h2: (p) => <h3 className="mt-2 text-base font-semibold text-gold-strong" {...p} />,
          h3: (p) => <h4 className="mt-1 font-semibold" {...p} />,
          p: (p) => <p {...p} />,
          ul: (p) => <ul className="ml-5 list-disc space-y-1" {...p} />,
          ol: (p) => <ol className="ml-5 list-decimal space-y-1" {...p} />,
          strong: (p) => <strong className="font-semibold text-fg" {...p} />,
          em: (p) => <em className="text-muted" {...p} />,
          blockquote: (p) => <blockquote className="border-l-2 border-gold/60 pl-3 text-muted" {...p} />,
          a: (p) => <a className="text-hextech hover:underline" target="_blank" rel="noreferrer" {...p} />,
          hr: () => <hr className="border-border" />,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
