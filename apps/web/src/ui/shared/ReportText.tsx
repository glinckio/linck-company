const title = 'text-[10px] font-semibold tracking-widest text-ink-soft uppercase';

/**
 * Light Markdown from an agent (Marcos's report, a meeting briefing): titles, bullets and
 * paragraphs. Rendered as text, never HTML.
 */
export function ReportText({
  text,
  testId,
  className = 'max-h-[55vh]',
}: {
  text: string;
  testId: string;
  className?: string;
}) {
  return (
    <div data-testid={testId} className={`${className} space-y-1 overflow-auto leading-relaxed`}>
      {text.split('\n').map((line, i) => {
        const key = `${i}-${line.slice(0, 12)}`;
        const plain = line.replace(/\*\*(.+?)\*\*/g, '$1');
        const heading = /^#{1,6}\s+(.*)$/.exec(plain);
        if (heading) {
          return (
            <h4 key={key} className={`${title} pt-2 first:pt-0`}>
              {heading[1]}
            </h4>
          );
        }
        const bullet = /^\s*[-*]\s+(.*)$/.exec(plain);
        if (bullet) {
          return (
            <p key={key} className="flex gap-2 pl-1">
              <span className="text-accent">•</span>
              <span>{bullet[1]}</span>
            </p>
          );
        }
        return plain.trim() ? <p key={key}>{plain}</p> : null;
      })}
    </div>
  );
}
