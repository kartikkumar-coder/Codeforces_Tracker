const MAX_DOCUMENT_CHARS = 4_000_000;
const MAX_DOCUMENT_NODES = 50_000;
const MAX_DOCUMENT_DEPTH = 128;

/** Bound recursive statement rendering for reader responses and cached HTML. */
export function parseStatementDocument(html: string): Document {
  if (html.length > MAX_DOCUMENT_CHARS) throw new Error('The public statement is too large to display.');
  const document = new DOMParser().parseFromString(html, 'text/html');
  const pending: Array<{ node: Node; depth: number }> = [{ node: document.body, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const entry = pending.pop()!;
    if (++count + pending.length + entry.node.childNodes.length > MAX_DOCUMENT_NODES || entry.depth > MAX_DOCUMENT_DEPTH) {
      throw new Error('The public statement is too complex to display.');
    }
    for (const child of entry.node.childNodes) pending.push({ node: child, depth: entry.depth + 1 });
  }
  return document;
}
