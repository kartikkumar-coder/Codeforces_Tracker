// Codeforces has no dedicated tags for these techniques. These IDs supplement
// its tags. References include the USACO Guide prefix-sum and segment-tree
// modules, cp-algorithms' segment tree practice list, and Codeforces recursion
// and traversal exercises. Names and ratings always come from the problemset.
// https://usaco.guide/silver/prefix-sums
// https://usaco.guide/plat/segtree-ext
// https://cp-algorithms.com/data_structures/segment_tree.html
// https://codeforces.com/topic/131522/en11
const CURATED_IDS: Readonly<Record<string, readonly string[]>> = {
  'prefix-sums': [
    '1398C', '2008E', '1826D', '2026D', '295A', '816B', '276C', '2030D',
    '1722E', '245H', '1873D', '433B', '466C', '1000C', '1873C', '313B',
    '1203D2', '1661D', '1516B', '242E', '961B', '363B', '1490G', '1675C',
    '1731C', '1808B', '1807G1', '1204E', '1779C', '1748C', '1469B', '1748E',
  ],
  'segment-tree': [
    '1181D', '838B', '1179C', '438D', '679E', '855F', '453E', '793F',
    '1572F', '339D', '380C', '1234D', '474F', '515E', '52C', '121E',
    '446C', '610E', '895E', '580E', '558E', '920F', '242E', '1114F', '869E',
    '474E', '750E', '482B', '786B',
  ],
  backtracking: [
    '550B', '96B', '476B', '581D', '401D', '1249C1', '1249C2', '1385D',
    '1620C', '115A', '580C', '208E', '337D', '500A', '727A', '1020B',
    '1829D', '570D', '161D', '191C', '1006E', '1076E', '1141G',
    '1388C', '1528A', '118E', '522A', '1176E', '687A', '219D',
  ],
};

const curated = new Map(Object.entries(CURATED_IDS).map(([topic, ids]) => [topic, new Set(ids)]));

export function curatedTopicIds(topicId: string): readonly string[] {
  return CURATED_IDS[topicId] ?? [];
}

/** Exclusions apply to tag matches only. Curated IDs take precedence. */
export function excludedTopicTags(topicId: string): readonly string[] {
  if (topicId === 'graphs') return ['trees', 'shortest paths', 'dsu', 'flows', '2-sat'];
  if (topicId === 'data-structures') return ['segment tree', 'fenwick tree', 'dsu'];
  return [];
}

export function isCuratedTopicProblem(topicId: string, contestId: number | undefined, index: string): boolean {
  return contestId !== undefined && (curated.get(topicId)?.has(String(contestId) + index) ?? false);
}
