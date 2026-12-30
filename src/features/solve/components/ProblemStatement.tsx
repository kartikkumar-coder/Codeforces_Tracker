import { createElement, Fragment, type ReactNode, useEffect, useState } from 'react';
import { parseStatementDocument } from '../model/statementDocument';
import { safeStatementUrl } from '../model/statementUrls';

const ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4',
  'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'sub', 'sup',
  'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
]);
const DROP_CONTENT_TAGS = new Set(['iframe', 'object', 'script', 'style', 'svg', 'video', 'audio']);
const ALLOWED_SPAN_CLASSES = new Set(['tex-span', 'tex-font-style', 'section-title', 'tex']);
const ALLOWED_DIV_CLASSES = new Set([
  'problem-statement', 'header', 'title', 'input-output', 'sample-test', 'input', 'output',
  'section-title', 'property-title', 'time-limit', 'memory-limit', 'input-file', 'output-file',
  'input-specification', 'output-specification', 'note',
]);
const MATH_DELIMITER = /\${6}([\s\S]+?)\${6}|\${3}([\s\S]+?)\${3}/g;

interface MathExpressionProps {
  tex: string;
  displayMode: boolean;
}

function MathExpression({ tex, displayMode }: MathExpressionProps) {
  const [rendered, setRendered] = useState<{
    tex: string;
    displayMode: boolean;
    html: string | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ]).then(([katexModule]) => {
      let html: string | null = null;
      try {
        html = katexModule.default.renderToString(tex, {
          displayMode,
          throwOnError: false,
          trust: false,
          maxSize: 12,
          maxExpand: 1000,
          strict: 'ignore',
        });
      } catch {
        // Keep the source readable if KaTeX cannot parse this formula.
      }
      if (active) setRendered({ tex, displayMode, html });
    }).catch(() => {
      if (active) setRendered({ tex, displayMode, html: null });
    });

    return () => {
      active = false;
    };
  }, [displayMode, tex]);

  const current = rendered?.tex === tex && rendered.displayMode === displayMode;
  if (!current || rendered.html === null) return <span>{tex}</span>;
  return <span dangerouslySetInnerHTML={{ __html: rendered.html }} />;
}

function renderMathText(text: string, key: string): ReactNode {
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIndex = 0;

  for (const match of text.matchAll(MATH_DELIMITER)) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push(text.slice(cursor, start));

    const displayMode = match[1] !== undefined;
    const tex = match[1] ?? match[2] ?? '';
    parts.push(
      <MathExpression
        key={key + '-math-' + matchIndex}
        tex={tex}
        displayMode={displayMode}
      />,
    );

    cursor = start + match[0].length;
    matchIndex += 1;
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length === 1 ? parts[0] : parts;
}

function renderStatementNode(node: Node, key: string, insideCode = false): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    return insideCode ? text : renderMathText(text, key);
  }
  if (!(node instanceof Element)) return null;

  const tag = node.tagName.toLowerCase();
  if (DROP_CONTENT_TAGS.has(tag)) return null;

  const codeContent = insideCode || tag === 'code' || tag === 'pre';
  const children = [...node.childNodes].map((child, index) => (
    renderStatementNode(child, key + '-' + index, codeContent)
  ));
  if (!ALLOWED_TAGS.has(tag)) return <Fragment key={key}>{children}</Fragment>;

  const props: Record<string, string> & { key: string } = { key };
  if (tag === 'span' || tag === 'div') {
    const allowedClasses = tag === 'span' ? ALLOWED_SPAN_CLASSES : ALLOWED_DIV_CLASSES;
    const classes = [...node.classList].filter((className) => allowedClasses.has(className));
    if (classes.length > 0) props.className = classes.join(' ');
  } else if (tag === 'a') {
    const href = safeStatementUrl(node.getAttribute('href') ?? '');
    if (href) {
      props.href = href;
      props.target = '_blank';
      props.rel = 'noopener noreferrer';
    }
  } else if (tag === 'img') {
    const src = safeStatementUrl(node.getAttribute('src') ?? '');
    if (src) props.src = src;
    props.alt = node.getAttribute('alt') ?? '';
  }

  return createElement(tag, props, ...children);
}

interface ProblemStatementProps {
  html: string;
  className?: string;
}

export function ProblemStatement({ html, className }: ProblemStatementProps) {
  let parsed: Document;
  try {
    parsed = parseStatementDocument(html);
  } catch {
    return <article className={className} aria-label="Problem statement">
      <p role="status">This statement is too large or complex to display. Use the Original statement link on Codeforces.</p>
    </article>;
  }
  const children = [...parsed.body.childNodes].map((node, index) => (
    renderStatementNode(node, 'statement-' + index)
  ));

  return <article className={className} tabIndex={0} aria-label="Problem statement">{children}</article>;
}
