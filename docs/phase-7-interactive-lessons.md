# Phase 7 interactive lessons

Practice study material includes step by step traces and short concept checks for implementation, prefix sums, binary search, graphs and dynamic programming at the foundation and developing levels. The existing lessons, worked examples, mistakes, labs and reference code remain available at all levels.

Reveal each trace one step at a time, choose an answer and check the explanation. Retry freely. Use **Practice this level** to move to the matching problem bank. Checks are local to the open lesson and reset when the topic or level changes. They do not mark a lesson complete or change judged mastery, training sync or diagnostic results.

The multiple choice examples cover five common topics. All other topics and levels use their authored chapter examples and reasoning checks in a guided reader. Learners can reveal steps, write a temporary answer and open hints or explanations. Notes are discarded when the lesson changes or closes. New multiple choice examples can be added to `study/interactive.ts`. Verify each answer and trace against the stated input before adding it.

Run `npm run test:run -- src/features/practice/__tests__/interactive-study.test.tsx src/features/practice/__tests__/practice-study.test.ts` for focused checks. The tests cover answer structure, retries, topic changes and the practice handoff.
