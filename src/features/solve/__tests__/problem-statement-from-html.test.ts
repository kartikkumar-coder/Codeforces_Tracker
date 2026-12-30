import { describe, expect, it } from 'vitest';
import { problemStatementFromHtml } from '@/features/solve/model/statementFromHtml';
import { safeStatementUrl } from '@/features/solve/model/statementUrls';
import { parseStatementDocument } from '@/features/solve/model/statementDocument';

describe('problemStatementFromHtml', () => {
  it('bounds statement documents before recursive rendering', () => {
    expect(() => parseStatementDocument('x'.repeat(4_000_001))).toThrow('too large');
    expect(() => parseStatementDocument('<div>'.repeat(140) + '</div>'.repeat(140))).toThrow('too complex');
    expect(() => parseStatementDocument('<br>'.repeat(50_001))).toThrow('too complex');
  });
  it('rejects malformed, credentialed and nonstandard-port links', () => {
    for (const url of ['https://[invalid', 'https://codeforces.com:444/x', 'https://user@codeforces.com/x',
      'https://codeforces.com\\@evil.test/x', '', '\n/x']) {
      expect(safeStatementUrl(url)).toBeNull();
    }
    expect(safeStatementUrl('/contest/2001')).toBe('https://codeforces.com/contest/2001');
    expect(safeStatementUrl('https://assets.codeforces.com/image.png')).toBe('https://assets.codeforces.com/image.png');
  });
  it('extracts the title and samples and removes unsafe statement markup', () => {
    const result = problemStatementFromHtml(`
      <div class="problem-statement">
        <div class="header">
          <div class="title">B2. Safe title</div>
          <div class="time-limit"><div class="property-title">time limit per test</div>2 seconds</div>
          <div class="memory-limit"><div class="property-title">memory limit per test</div>256 megabytes</div>
        </div>
        <div class="statement">
          <p>Read <b>n</b>.</p>
          <script>steal()</script>
          <a href="javascript:alert(1)" onclick="steal()">bad link</a>
          <a href="/contest/2001">safe link</a>
          <img src="https://attacker.example/pixel" onerror="steal()" alt="diagram">
        </div>
        <div class="sample-test">
          <div class="input"><pre>7<br>8</pre></div>
          <div class="output"><pre>15</pre></div>
        </div>
      </div>
    `, 2001, 'B2');

    expect(result.name).toBe('Safe title');
    expect(result.samples).toEqual([{ input: '7\n8', output: '15' }]);
    expect(result.statement_html).toContain('Read <b>n</b>.');
    expect(result.statement_html).toContain('class="time-limit"');
    expect(result.statement_html).toContain('class="property-title"');
    expect(result.statement_html).toContain('href="https://codeforces.com/contest/2001"');
    expect(result.statement_html).not.toContain('steal()');
    expect(result.statement_html).not.toContain('javascript:');
    expect(result.statement_html).not.toContain('attacker.example');
    expect(result.source_url).toBe('https://codeforces.com/problemset/problem/2001/B2');
  });

  it('rejects a Codeforces response without a public statement', () => {
    expect(() => problemStatementFromHtml('<html><body>blocked</body></html>', 1, 'A'))
      .toThrow('readable public problem statement');
  });
});
