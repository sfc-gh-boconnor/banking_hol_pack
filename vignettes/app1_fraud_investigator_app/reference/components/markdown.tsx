// Shows evidence text written in simple markdown (bold, italics, line breaks, bullet lists) as
// formatted React elements. Builds elements, never raw HTML, so case text can't inject markup.
import type { ReactNode } from 'react';

function inline(text: string, key: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g).filter(Boolean).map((part, i) =>
    part.startsWith('**') ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong>
      : part.startsWith('*') && part.length > 2 ? <em key={`${key}-${i}`}>{part.slice(1, -1)}</em>
      : part,
  );
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];
  const flush = () => {
    if (bullets.length) blocks.push(<ul key={`ul${blocks.length}`} className="ml-4 list-disc">{bullets.map((b, i) => <li key={i}>{inline(b, `b${i}`)}</li>)}</ul>);
    bullets = [];
  };
  // notes often run sections together on one line ("... **Decision:** ... - item - item")
  const lines = text.replace(/\s+(?=\*\*[^*]+:\*\*)/g, '\n').replace(/\s+-\s+(?=[A-Z])/g, '\n- ').split(/\n+/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (/^[-*•]\s+/.test(line)) { bullets.push(line.replace(/^[-*•]\s+/, '')); return; }
    flush();
    blocks.push(<p key={`p${i}`}>{inline(line.replace(/^#+\s*/, ''), `p${i}`)}</p>);
  });
  flush();
  return <div className={className}>{blocks}</div>;
}
