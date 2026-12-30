const MAX_STATEMENT_BYTES = 3_000_000;

/** Read decoded response bytes without buffering an unbounded body. */
export async function readBoundedStatement(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_STATEMENT_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error('The public statement response is too large.');
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock();
  }
}
