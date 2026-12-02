import type { ReactNode } from 'react';

/** **bold** inside a line. Everything else stays plain text (no HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={index} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      part
    ),
  );
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;

/**
 * The model writes a little Markdown: paragraphs, bullet lists and bold.
 * Render just that much, safely, rather than pulling in a Markdown library.
 */
export function ChatText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flush = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={`l${blocks.length}`} className="list-disc space-y-1 pl-5">
        {list.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of text.split('\n')) {
    const line = raw.replace(/^#+\s*/, '');
    if (BULLET.test(line)) {
      list.push(line.replace(BULLET, ''));
    } else {
      flush();
      if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(line)}</p>);
    }
  }
  flush();

  return <div className="space-y-2">{blocks}</div>;
}
