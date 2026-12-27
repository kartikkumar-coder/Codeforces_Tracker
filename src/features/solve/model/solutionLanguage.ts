export type SolutionLanguage = 'cpp17' | 'python3' | 'java17';

export const SOLUTION_LANGUAGES: ReadonlyArray<{ value: SolutionLanguage; label: string }> = [
  { value: 'cpp17', label: 'C++17' },
  { value: 'python3', label: 'Python 3' },
  { value: 'java17', label: 'Java 17' },
];

export const LANGUAGE_NOTES: Record<SolutionLanguage, { input: string; runtime: string }> = {
  cpp17: { input: 'Use cin with sync_with_stdio(false) and cin.tie(nullptr) for large inputs.',
    runtime: 'The browser compiler supports C++17 without threading or C++ exceptions.' },
  python3: { input: 'Read tokens with sys.stdin.buffer.read().split() for large whitespace separated inputs.',
    runtime: 'Python runs in a browser runtime. Large inputs may be slower than on Codeforces.' },
  java17: { input: 'Use buffered input and a StringTokenizer for large inputs. Use long for wide sums.',
    runtime: 'Java 17 runs in a browser runtime. The public class must be named Main.' },
};

/** Offer a language-specific next step only for recognizable diagnostics. */
export function diagnosticHint(language: SolutionLanguage, message: string): string | null {
  if (language === 'python3' && /IndentationError|TabError/.test(message)) return 'Check indentation and avoid mixing tabs with spaces.';
  if (language === 'python3' && /SyntaxError/.test(message)) return 'Check the indicated line and the preceding line for missing punctuation.';
  if (language === 'java17' && /cannot find symbol/i.test(message)) return 'Check the symbol name, imports and the scope of its declaration.';
  if (language === 'java17' && /class .* is public.*file|class Main/i.test(message)) return 'The public class must be named Main.';
  if (language === 'cpp17' && /undefined reference/i.test(message)) return 'Check that each declared function has a matching definition.';
  if (language === 'cpp17' && /was not declared|does not name a type/i.test(message)) return 'Check the declaration, header and scope of the named symbol.';
  return null;
}

/** Used only when a problem and language have no saved draft. */
export function starterSource(language: SolutionLanguage): string {
  if (language === 'python3') return `import sys


def solve():
    tokens = iter(sys.stdin.buffer.read().split())
    # Read tokens with next(tokens), then print the answer.


if __name__ == "__main__":
    solve()
`;
  if (language === 'java17') return `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws Exception {
        FastScanner fs = new FastScanner(System.in);
        // Read input and print the answer.
    }

    static class FastScanner {
        private final BufferedReader reader;
        private StringTokenizer tokens;
        FastScanner(InputStream in) { reader = new BufferedReader(new InputStreamReader(in)); }
        String next() throws IOException {
            while (tokens == null || !tokens.hasMoreTokens()) {
                String line = reader.readLine();
                if (line == null) return null;
                tokens = new StringTokenizer(line);
            }
            return tokens.nextToken();
        }
        int nextInt() throws IOException { return Integer.parseInt(next()); }
        long nextLong() throws IOException { return Long.parseLong(next()); }
    }
}
`;
  return `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // Read input and print the answer.
    return 0;
}
`;
}
