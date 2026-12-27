import { Check, Copy, Download } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';

interface MarkdownRendererProps {
  content: string;
}

function isSafeUrl(url: string): boolean {
  if (url.startsWith('data:image/')) {
    return true;
  }
  try {
    const parsed = new URL(url, 'https://example.com');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 text-slate-100 dark:border-slate-800">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-3.5 py-2 text-xs text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-500"
          aria-label="Copy code"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-teal-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  // Image pattern ![alt](url) ko sabse pehle add kiya hai
  const pattern = /(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('![')) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (imgMatch && isSafeUrl(imgMatch[2])) {
        const altText = imgMatch[1] || 'Generated Image';
        const imgSrc = imgMatch[2];
        tokens.push(
          <div key={key} className="my-2.5 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-sm dark:border-slate-700 dark:bg-slate-900">
            <img
              src={imgSrc}
              alt={altText}
              className="max-h-[420px] w-full max-w-md object-cover"
              loading="lazy"
            />
            <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span className="truncate">{altText}</span>
              <a
                href={imgSrc}
                target="_blank"
                rel="noopener noreferrer"
                download="nexai-image.png"
                className="inline-flex items-center gap-1 font-medium text-teal-600 hover:underline dark:text-teal-400"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Open / Save</span>
              </a>
            </div>
          </div>,
        );
      } else {
        tokens.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={key} className="font-semibold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={key}
          className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.875em] font-mono text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isSafeUrl(linkMatch[2])) {
        tokens.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-teal-700 underline decoration-teal-700/40 underline-offset-2 hover:decoration-teal-700 dark:text-teal-400 dark:decoration-teal-400/40"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        tokens.push(token);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

function renderTextBlocks(segment: string, baseKey: string): ReactNode[] {
  const lines = segment.split('\n');
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? 'mt-4 mb-2 text-lg font-semibold text-slate-900 dark:text-white font-display'
          : level === 2
            ? 'mt-3.5 mb-1.5 text-base font-semibold text-slate-900 dark:text-white font-display'
            : 'mt-3 mb-1 text-[15px] font-semibold text-slate-900 dark:text-white font-display';
      elements.push(
        <div key={`${baseKey}-h-${i}`} className={cls}>
          {renderInline(text, `${baseKey}-hi-${i}`)}
        </div>,
      );
      i += 1;
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`${baseKey}-ul-${i}`} className="my-2 list-disc space-y-1.5 pl-5">
          {items.map((item, idx) => (
            <li key={`${baseKey}-uli-${i}-${idx}`} className="leading-relaxed">
              {renderInline(item, `${baseKey}-ulii-${i}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`${baseKey}-ol-${i}`} className="my-2 list-decimal space-y-1.5 pl-5">
          {items.map((item, idx) => (
            <li key={`${baseKey}-oli-${i}-${idx}`} className="leading-relaxed">
              {renderInline(item, `${baseKey}-olii-${i}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote
          key={`${baseKey}-bq-${i}`}
          className="my-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-slate-700 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300"
        >
          {quoteLines.map((ql, idx) => (
            <p key={`${baseKey}-bql-${idx}`} className="leading-relaxed">
              {renderInline(ql, `${baseKey}-bqli-${idx}`)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    elements.push(
      <div key={`${baseKey}-p-${i}`} className="my-2 leading-[1.7] first:mt-0 last:mb-0">
        {paraLines.map((pl, idx) => (
          <Fragment key={`${baseKey}-pl-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(pl, `${baseKey}-pli-${i}-${idx}`)}
          </Fragment>
        ))}
      </div>,
    );
  }

  return elements;
}

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
  const parts: Array<{ type: 'text' | 'code'; content: string; lang?: string }> = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: content.slice(lastIndex, match.index) });
    }
    parts.push({
      type: 'code',
      lang: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push({ type: 'text', content: content.slice(lastIndex) });
  }

  return (
    <div className="text-[15px] text-slate-800 dark:text-slate-200 break-words">
      {parts.map((part, idx) =>
        part.type === 'code' ? (
          <CodeBlock key={`cb-${idx}`} language={part.lang || ''} code={part.content} />
        ) : (
          <Fragment key={`txt-${idx}`}>{renderTextBlocks(part.content, `blk-${idx}`)}</Fragment>
        ),
      )}
    </div>
  );
}