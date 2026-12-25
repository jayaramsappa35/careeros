import React from 'react';
import { Copy, Check } from 'lucide-react';
import { useToast } from '../context/ToastContext.tsx';

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches **bold**, *italic*, or `code` safely without HTML injection.
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-[#101411] dark:text-[#F4F6F4]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="px-1.5 py-0.5 rounded bg-[#EAEFE9] dark:bg-[#1E241F] font-mono text-[12px] text-[#2A3F13] dark:text-[#B9FF62]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function SafeMarkdown({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];

  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push(
        <pre
          key={`block-${blockKey++}`}
          className="my-3 p-3.5 rounded-xl bg-[#101411] dark:bg-[#0B0D0C] border border-[#242A25] text-[#E7ECE8] font-mono text-xs overflow-x-auto leading-relaxed"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(line.trim());
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const headingClass =
        level === 1
          ? 'text-lg font-bold mt-4 mb-2 text-[#101411] dark:text-[#F4F6F4]'
          : level === 2
          ? 'text-base font-semibold mt-4 mb-1.5 text-[#101411] dark:text-[#F4F6F4]'
          : 'text-sm font-semibold mt-3 mb-1 text-[#101411] dark:text-[#F4F6F4]';
      blocks.push(
        <h3 key={`block-${blockKey++}`} className={headingClass}>
          {renderInline(headingText, `h-${blockKey}`)}
        </h3>
      );
      i++;
      continue;
    }

    // Unordered list
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`block-${blockKey++}`} className="my-2 ml-4 space-y-1.5 list-disc marker:text-[#6C8C3A] dark:marker:text-[#B9FF62]">
          {items.map((item, idx) => (
            <li key={idx} className="text-sm text-[#2E3830] dark:text-[#CFD7D0] leading-relaxed">
              {renderInline(item, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`block-${blockKey++}`} className="my-2 ml-5 space-y-1.5 list-decimal marker:font-mono marker:text-xs marker:text-[#6C8C3A] dark:marker:text-[#B9FF62]">
          {items.map((item, idx) => (
            <li key={idx} className="text-sm text-[#2E3830] dark:text-[#CFD7D0] leading-relaxed">
              {renderInline(item, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      blocks.push(<hr key={`block-${blockKey++}`} className="my-4 border-[#E2E7E1] dark:border-[#242A25]" />);
      i++;
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`block-${blockKey++}`} className="my-2 text-sm text-[#2E3830] dark:text-[#CFD7D0] leading-relaxed">
        {renderInline(paraLines.join(' '), `p-${blockKey}`)}
      </p>
    );
  }

  return <div className="space-y-0.5">{blocks}</div>;
}

export function CopyMarkdownButton({ markdown, label = 'Copy Markdown' }: { markdown: string; label?: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      toast.success('Copied Markdown to clipboard');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-[#D4DBD3] dark:border-[#2C332D] text-xs font-medium text-[#101411] dark:text-[#E7ECE8] hover:bg-[#EAEEE9] dark:hover:bg-[#1D221E] transition whitespace-nowrap shrink-0 cursor-pointer"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-[#3B6B00] dark:text-[#B9FF62]" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}
