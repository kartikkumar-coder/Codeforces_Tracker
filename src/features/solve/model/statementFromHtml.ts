import type { ProblemStatement } from '@/shared/types';

const ALLOWED_TAGS = new Set([
  'a', 'b', 'blockquote', 'br', 'code', 'div', 'em', 'h1', 'h2', 'h3', 'h4',
  'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'sub', 'sup',
  'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
]);
const VOID_TAGS = new Set(['br', 'hr', 'img']);
const DROP_CONTENT_TAGS = new Set(['iframe', 'object', 'script', 'style', 'svg', 'video', 'audio']);
const ALLOWED_CLASSES = new Set(['tex-span', 'tex-font-style', 'section-title', 'tex']);
const ALLOWED_DIV_CLASSES = new Set([
  'problem-statement', 'header', 'title', 'input-output', 'sample-test', 'input', 'output',
  'section-title', 'property-title', 'time-limit', 'memory-limit', 'input-file', 'output-file',
  'input-specification', 'output-specification', 'note',
]);

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replaceAll('"', '&quot;').replaceAll("'", '&#x27;');
}

function safeCodeforcesUrl(value: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(value, baseUrl);
    const host = resolved.hostname.toLowerCase();
    if (resolved.protocol !== 'https:' || (host !== 'codeforces.com' && !host.endsWith('.codeforces.com'))) {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

function sanitizeNode(node: Node, baseUrl: string): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? '');
  if (!(node instanceof Element)) return '';

  const tag = node.tagName.toLowerCase();
  if (DROP_CONTENT_TAGS.has(tag)) return '';
  const children = [...node.childNodes].map((child) => sanitizeNode(child, baseUrl)).join('');
  if (!ALLOWED_TAGS.has(tag)) return children;

  const attributes: string[] = [];
  if (tag === 'span' || tag === 'div') {
    const allowed = tag === 'span' ? ALLOWED_CLASSES : ALLOWED_DIV_CLASSES;
    const classes = [...node.classList].filter((name) => allowed.has(name));
    if (classes.length > 0) attributes.push(`class="${escapeAttribute(classes.join(' '))}"`);
  } else if (tag === 'img') {
    const source = safeCodeforcesUrl(node.getAttribute('src') ?? '', baseUrl);
    if (source) attributes.push(`src="${escapeAttribute(source)}"`);
    attributes.push(`alt="${escapeAttribute(node.getAttribute('alt') ?? '')}"`);
  } else if (tag === 'a') {
    const href = safeCodeforcesUrl(node.getAttribute('href') ?? '', baseUrl);
    if (href) {
      attributes.push(
        `href="${escapeAttribute(href)}"`,
        'target="_blank"',
        'rel="noopener noreferrer"',
      );
    }
  }

  const attrText = attributes.length > 0 ? ` ${attributes.join(' ')}` : '';
  if (VOID_TAGS.has(tag)) return `<${tag}${attrText}>`;
  return `<${tag}${attrText}>${children}</${tag}>`;
}

function sampleText(node: Element): string {
  const visit = (current: Node): string => {
    if (current.nodeType === Node.TEXT_NODE) return current.textContent ?? '';
    if (!(current instanceof Element)) return '';
    if (current.tagName.toLowerCase() === 'br') return '\n';
    return [...current.childNodes].map(visit).join('');
  };
  return visit(node).replace(/\r\n?/g, '\n').replace(/^\n|\n$/g, '');
}

export function problemStatementFromHtml(
  documentHtml: string,
  contestId: number,
  index: string,
): ProblemStatement {
  const sourceUrl = `https://codeforces.com/problemset/problem/${contestId}/${index}`;
  const document = new DOMParser().parseFromString(documentHtml, 'text/html');
  const statement = document.querySelector('div.problem-statement');
  if (!statement) throw new Error('Codeforces did not return a readable public problem statement.');
  const title = statement.querySelector('.header .title')?.textContent?.trim() ?? '';
  const name = title.replace(/^[A-Z][0-9]{0,2}\.\s*/, '') || index;

  const samples = [...statement.querySelectorAll('div.sample-test')].flatMap((sample) => {
    const input = sample.querySelector('div.input pre');
    const output = sample.querySelector('div.output pre');
    return input && output
      ? [{ input: sampleText(input), output: sampleText(output) }]
      : [];
  });

  return {
    contest_id: contestId,
    index,
    name,
    statement_html: sanitizeNode(statement, sourceUrl),
    samples,
    source_url: sourceUrl,
  };
}
