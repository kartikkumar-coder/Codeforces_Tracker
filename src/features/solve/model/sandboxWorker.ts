/**
 * Run a standalone worker inside an opaque-origin frame. Learner code must
 * never inherit the application's origin or session cookies.
 */
const DOCUMENT = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net https://cjrtnc.leaningtech.com; connect-src https://cdn.jsdelivr.net https://cjrtnc.leaningtech.com; worker-src blob:">
<script>
addEventListener('message', function initialize(event) {
  if (event.source !== parent || !event.ports[0] || typeof event.data.code !== 'string') return;
  removeEventListener('message', initialize);
  const port = event.ports[0];
  try {
    const url = URL.createObjectURL(new Blob([event.data.code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = event => port.postMessage({ type: 'message', data: event.data });
    worker.onerror = event => port.postMessage({ type: 'error', message: event.message || 'The isolated runtime failed.' });
    port.onmessage = event => worker.postMessage(event.data);
  } catch (error) {
    port.postMessage({ type: 'error', message: String(error) });
  }
});
</script>`;

export class SandboxWorker {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  private readonly frame = document.createElement('iframe');
  private readonly channel = new MessageChannel();
  private readonly controller = new AbortController();
  private closed = false;

  constructor(url: string) {
    const frame = this.frame;
    frame.title = 'Isolated code runtime';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.referrerPolicy = 'no-referrer';
    frame.hidden = true;
    const loaded = new Promise<void>(resolve => { frame.onload = () => resolve(); });
    this.channel.port1.onmessage = (event: MessageEvent<{ type: string; data?: unknown; message?: string }>) => {
      if (this.closed) return;
      if (event.data.type === 'message') this.onmessage?.(new MessageEvent('message', { data: event.data.data }));
      else if (event.data.type === 'error') this.onerror?.(new ErrorEvent('error', { message: event.data.message }));
    };
    frame.srcdoc = DOCUMENT;
    document.body.appendChild(frame);
    void (async () => {
      const [response] = await Promise.all([
        fetch(url, { credentials: 'omit', signal: this.controller.signal }), loaded,
      ]);
      if (!response.ok) throw new Error('The isolated runtime could not be loaded.');
      const code = await response.text();
      if (this.closed) return;
      frame.contentWindow?.postMessage({ code }, '*', [this.channel.port2]);
    })().catch(error => {
      if (!this.closed) this.onerror?.(new ErrorEvent('error', { message: error instanceof Error ? error.message : String(error) }));
    });
  }

  postMessage(data: unknown): void {
    if (!this.closed) this.channel.port1.postMessage(data);
  }

  terminate(): void {
    if (this.closed) return;
    this.closed = true;
    this.controller.abort();
    this.channel.port1.close();
    this.channel.port2.close();
    this.frame.remove();
  }
}
