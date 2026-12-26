import { describe, expect, it } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { ProblemStatement } from '@/features/solve/components/ProblemStatement';

describe('ProblemStatement', () => {
  it('makes the scrolling statement reachable by keyboard', () => {
    const { getByRole } = render(<ProblemStatement html="<p>Statement</p>" className="overflow-auto" />);
    const statement = getByRole('article', { name: 'Problem statement' });
    statement.focus();
    expect(statement).toHaveFocus();
  });

  it('renders Codeforces inline and display math delimiters with KaTeX', async () => {
    const { container } = render(
      <ProblemStatement html="<div class='problem-statement'><p>There are $$$n$$$ items and $$$i$$$ is an index.</p><p>$$$x + 1 = 2$$$</p><p>$$$$$$\sum_{i=1}^{n} i$$$$$$</p></div>" />,
    );

    await waitFor(() => expect(container.querySelectorAll('.katex')).toHaveLength(4));
    expect(container.querySelector('.katex-display')).toBeInTheDocument();
    expect(container.textContent).not.toContain('$$$');
  });

  it('leaves formulas in code literal and filters unsafe markup and URLs', () => {
    const { container } = render(
      <ProblemStatement html="<div class='problem-statement'><p>Example <code>$$$x$$$</code></p><script>run()</script><a href='javascript:alert(1)'>unsafe link</a><img src='https://attacker.example/track' onerror='run()' alt='diagram'></div>" />,
    );

    expect(container.querySelector('code')?.textContent).toBe('$$$x$$$');
    expect(container.querySelector('script')).not.toBeInTheDocument();
    expect(container.querySelector('a')).not.toHaveAttribute('href');
    expect(container.querySelector('img')).not.toHaveAttribute('src');
    expect(container.querySelector('img')).not.toHaveAttribute('onerror');
  });
});
