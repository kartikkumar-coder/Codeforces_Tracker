import { starterSource, type SolutionLanguage } from '@/features/solve/model/solutionLanguage';

interface Example {
  title: string;
  complexity: string;
  bodies: Record<SolutionLanguage, string>;
}

// These examples are optional study material for specific public problems.
// Each language uses the same algorithm so its costs can be compared directly.
const EXAMPLES: Readonly<Record<string, Example>> = {
  '4/A': {
    title: 'Check whether an even split exists',
    complexity: 'O(1) time and O(1) extra space in all three languages.',
    bodies: {
      cpp17: '    int w;\n    cin >> w;\n    cout << (w > 2 && w % 2 == 0 ? "YES" : "NO") << \'\\n\';',
      python3: '    w = int(next(tokens))\n    print("YES" if w > 2 and w % 2 == 0 else "NO")',
      java17: '        int w = fs.nextInt();\n        System.out.println(w > 2 && w % 2 == 0 ? "YES" : "NO");',
    },
  },
  '580/A': {
    title: 'Track the longest nondecreasing run',
    complexity: 'O(n) time and O(1) extra state beyond input storage. Python reads tokens into memory.',
    bodies: {
      cpp17: '    int n; cin >> n;\n    int previous = 0, run = 0, best = 0;\n    for (int i = 0; i < n; ++i) {\n        int x; cin >> x;\n        run = (i == 0 || x >= previous) ? run + 1 : 1;\n        best = max(best, run); previous = x;\n    }\n    cout << best << \'\\n\';',
      python3: '    n = int(next(tokens))\n    previous = None\n    run = best = 0\n    for _ in range(n):\n        x = int(next(tokens))\n        run = run + 1 if previous is None or x >= previous else 1\n        best = max(best, run)\n        previous = x\n    print(best)',
      java17: '        int n = fs.nextInt();\n        int previous = 0, run = 0, best = 0;\n        for (int i = 0; i < n; ++i) {\n            int x = fs.nextInt();\n            run = (i == 0 || x >= previous) ? run + 1 : 1;\n            best = Math.max(best, run); previous = x;\n        }\n        System.out.println(best);',
    },
  },
  '279/B': {
    title: 'Maintain a window of consecutive books',
    complexity: 'O(n) time and O(n) space for the values. Each end of the window moves at most n times.',
    bodies: {
      cpp17: '    int n; long long t; cin >> n >> t;\n    vector<int> a(n);\n    for (int &x : a) cin >> x;\n    long long sum = 0; int left = 0, best = 0;\n    for (int right = 0; right < n; ++right) {\n        sum += a[right];\n        while (sum > t && left <= right) sum -= a[left++];\n        best = max(best, right - left + 1);\n    }\n    cout << best << \'\\n\';',
      python3: '    n, t = int(next(tokens)), int(next(tokens))\n    a = [int(next(tokens)) for _ in range(n)]\n    total = left = best = 0\n    for right, value in enumerate(a):\n        total += value\n        while total > t and left <= right:\n            total -= a[left]\n            left += 1\n        best = max(best, right - left + 1)\n    print(best)',
      java17: '        int n = fs.nextInt(); long t = fs.nextLong();\n        int[] a = new int[n];\n        for (int i = 0; i < n; ++i) a[i] = fs.nextInt();\n        long sum = 0; int left = 0, best = 0;\n        for (int right = 0; right < n; ++right) {\n            sum += a[right];\n            while (sum > t && left <= right) sum -= a[left++];\n            best = Math.max(best, right - left + 1);\n        }\n        System.out.println(best);',
    },
  },
};

export function languageExample(target: { contestId: number; index: string }, language: SolutionLanguage) {
  const example = EXAMPLES[`${target.contestId}/${target.index}`];
  if (!example) return null;
  const marker = language === 'cpp17' ? '    // Read input and print the answer.\n    return 0;'
    : language === 'java17' ? '        // Read input and print the answer.' : '    # Read tokens with next(tokens), then print the answer.';
  return { title: example.title, complexity: example.complexity, source: starterSource(language).replace(marker,
    example.bodies[language] + (language === 'cpp17' ? '\n    return 0;' : '')) };
}
