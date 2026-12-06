import React from "react";

interface MarkdownMessageProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  // Split by **bold** and `code`
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[12px] text-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({ content }) => {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;
  let codeBuffer: string[] | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listBuffer) return;
    if (listBuffer.ordered) {
      elements.push(
        <ol
          key={`${keyPrefix}-ol`}
          className="my-2 ml-5 list-decimal space-y-1.5 text-sm leading-relaxed text-slate-700"
        >
          {listBuffer.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>
      );
    } else {
      elements.push(
        <ul
          key={`${keyPrefix}-ul`}
          className="my-2 ml-5 list-disc space-y-1.5 text-sm leading-relaxed text-slate-700"
        >
          {listBuffer.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>
      );
    }
    listBuffer = null;
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trimEnd();

    if (line.startsWith("```")) {
      flushList(`line-${index}`);
      if (codeBuffer !== null) {
        elements.push(
          <pre
            key={`code-${index}`}
            className="my-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100"
          >
            <code>{codeBuffer.join("\n")}</code>
          </pre>
        );
        codeBuffer = null;
      } else {
        codeBuffer = [];
      }
      continue;
    }

    if (codeBuffer !== null) {
      codeBuffer.push(line);
      continue;
    }

    if (!line.trim()) {
      flushList(`empty-${index}`);
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      flushList(`h-${index}`);
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      elements.push(
        <div
          key={`heading-${index}`}
          className={
            level === 1
              ? "mt-3 mb-1.5 text-base font-semibold text-slate-900"
              : "mt-2.5 mb-1 text-sm font-semibold text-slate-900"
          }
        >
          {renderInline(headingText)}
        </div>
      );
      continue;
    }

    const orderedMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (orderedMatch) {
      if (!listBuffer || !listBuffer.ordered) {
        flushList(`sw-ol-${index}`);
        listBuffer = { ordered: true, items: [] };
      }
      listBuffer.items.push(orderedMatch[1]);
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    if (bulletMatch) {
      if (!listBuffer || listBuffer.ordered) {
        flushList(`sw-ul-${index}`);
        listBuffer = { ordered: false, items: [] };
      }
      listBuffer.items.push(bulletMatch[1]);
      continue;
    }

    flushList(`p-${index}`);
    elements.push(
      <p key={`p-${index}`} className="my-1.5 text-sm leading-relaxed text-slate-700">
        {renderInline(line)}
      </p>
    );
  }

  flushList("end");
  if (codeBuffer !== null) {
    elements.push(
      <pre
        key="code-end"
        className="my-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100"
      >
        <code>{codeBuffer.join("\n")}</code>
      </pre>
    );
  }

  return <div className="space-y-0.5">{elements}</div>;
};
