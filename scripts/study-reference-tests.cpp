#include <bits/stdc++.h>
using namespace std;

namespace implementation {
#include "../src/features/practice/study/cpp/implementation.cpp"
}
namespace brute {
#include "../src/features/practice/study/cpp/brute-force.cpp"
}
namespace sorting {
#include "../src/features/practice/study/cpp/sorting.cpp"
}
namespace prefix {
#include "../src/features/practice/study/cpp/prefix-sums.cpp"
}
namespace pointers {
#include "../src/features/practice/study/cpp/two-pointers.cpp"
}
namespace binary {
#include "../src/features/practice/study/cpp/binary-search.cpp"
}
namespace greedy {
#include "../src/features/practice/study/cpp/greedy.cpp"
}
namespace structures {
#include "../src/features/practice/study/cpp/data-structures.cpp"
}
namespace backtrack {
#include "../src/features/practice/study/cpp/backtracking.cpp"
}
namespace number {
#include "../src/features/practice/study/cpp/number-theory.cpp"
}
namespace strings {
#include "../src/features/practice/study/cpp/strings.cpp"
}
namespace graphs {
#include "../src/features/practice/study/cpp/graphs.cpp"
}
namespace trees {
#include "../src/features/practice/study/cpp/trees.cpp"
}
namespace paths {
#include "../src/features/practice/study/cpp/shortest-paths.cpp"
}
namespace dsu {
#include "../src/features/practice/study/cpp/dsu.cpp"
}
namespace dp {
#include "../src/features/practice/study/cpp/dp.cpp"
}
namespace bits {
#include "../src/features/practice/study/cpp/bitmasks.cpp"
}
namespace combinatorics {
#include "../src/features/practice/study/cpp/combinatorics.cpp"
}
namespace segment {
#include "../src/features/practice/study/cpp/segment-tree.cpp"
}
namespace divide {
#include "../src/features/practice/study/cpp/divide-conquer.cpp"
}

int main() {
    mt19937 rng(721903);
    auto rnd = [&](int lo, int hi) { return uniform_int_distribution<int>(lo, hi)(rng); };
    assert(implementation::replay({{2,4,false},{1,3,false},{2,0,true},{2,5,false}}) == 9);
    assert(!brute::bestSubset({1,2}, -1));
    assert(brute::bestSubset({-4,3}, -2) == -4);
    assert(sorting::countInversions({2,2}) == 0);
    assert(prefix::batchAdd({1,2,3,4}, {{1,3,5},{2,4,-2}}) == vector<long long>({1,7,6,2}));
    assert(prefix::batchAdd({LLONG_MIN, LLONG_MAX}, {}) == vector<long long>({LLONG_MIN, LLONG_MAX}));
    assert(pointers::longestWindow({0,0,0}, 0) == 3);
    assert(pointers::longestWindow({LLONG_MAX, LLONG_MAX}, LLONG_MAX) == 1);
    segment::RangeAddSum emptyTree({});
    emptyTree.add(0, 0, 7);
    assert(emptyTree.query(0, 0) == 0);
    assert(binary::minCapacity({3,2,2}, 2) == 4);
    assert(greedy::maxMeetings({{0,1},{1,2}}) == 2);
    assert(structures::windowMin({3,3,3}, 2) == vector<long long>({3,3}));
    assert(backtrack::subsetWitness({2,4}, 0) == vector<int>{});
    assert(!backtrack::subsetWitness({2,4}, 3));
    assert(strings::patternStarts("ababa", "aba") == vector<int>({0,2}));
    assert(combinatorics::countDivisible(10, {2,2,3}) == 7);
    assert(dp::minMergeCost({2,1,3}) == 9);
    assert(bits::subsetZeta({1,2,3,4}, 2) == vector<long long>({1,3,4,10}));
    // Exercise the published bounds as well as the small randomized oracle cases.
    assert(divide::closestSquared({{-1000000000LL,-1000000000LL},{1000000000LL,1000000000LL}})
           == 8000000000000000000LL);
    assert(binary::minCapacity({1000000000LL,1000000000LL,1000000000LL}, 1) == 3000000000LL);
    assert(prefix::batchAdd({1000000000LL,-1000000000LL}, {{0,2,1000000000LL}})
           == vector<long long>({2000000000LL,0}));
    segment::RangeAddSum wideTree(vector<long long>(200000, 10000));
    for (int i = 0; i < 200000; ++i) wideTree.add(0, 200000, 10000);
    assert(wideTree.query(0, 200000) == 400002000000000LL);
    assert(combinatorics::countDivisible(1000000000000LL, {1,2,3,1000000000000LL}) == 1000000000000LL);

    for (int trial = 0; trial < 250; ++trial) {
        int n = rnd(1, 8);
        vector<long long> a(n), positive(n);
        vector<int> small(n);
        for (int i = 0; i < n; ++i) {
            a[i] = rnd(-5, 7); positive[i] = rnd(0, 7); small[i] = (int)positive[i];
        }
        long long inversions = 0;
        for (int i = 0; i < n; ++i)
            for (int j = i + 1; j < n; ++j) inversions += a[i] > a[j];
        assert(sorting::countInversions(a) == inversions);

        int W = rnd(-12, 12), target = rnd(0, 25);
        optional<long long> best;
        bool reachable = false;
        for (int mask = 0; mask < (1 << n); ++mask) {
            long long sum = 0, nonnegative = 0;
            for (int i = 0; i < n; ++i) if (mask & (1 << i)) { sum += a[i]; nonnegative += small[i]; }
            if (sum <= W && (!best || sum > *best)) best = sum;
            reachable |= nonnegative == target;
        }
        assert(brute::bestSubset(a, W) == best);
        auto witness = backtrack::subsetWitness(small, target);
        assert(witness.has_value() == reachable);
        if (witness) {
            set<int> used;
            int sum = 0;
            for (int i : *witness) { assert(used.insert(i).second); sum += small.at(i); }
            assert(sum == target);
        }

        int K = rnd(0, 15), length = 0, k = rnd(1, n);
        vector<long long> minima;
        for (int l = 0; l < n; ++l) {
            long long sum = 0;
            for (int r = l; r < n; ++r) {
                sum += positive[r];
                if (sum <= K) length = max(length, r - l + 1);
            }
            if (l + k <= n) minima.push_back(*min_element(positive.begin()+l, positive.begin()+l+k));
        }
        assert(pointers::longestWindow(positive, K) == length);
        assert(structures::windowMin(positive, k) == minima);

        vector<prefix::Addition> updates;
        vector<long long> expected = a;
        for (int q = 0; q < 8; ++q) {
            int l = rnd(0,n), r = rnd(l,n), x = rnd(-5,5);
            updates.push_back({l,r,x});
            for (int i = l; i < r; ++i) expected[i] += x;
        }
        assert(prefix::batchAdd(a, updates) == expected);
        segment::RangeAddSum tree(a);
        expected = a;
        for (int q = 0; q < 20; ++q) {
            int l = rnd(0,n), r = rnd(l,n), x = rnd(-5,5);
            tree.add(l,r,x);
            for (int i = l; i < r; ++i) expected[i] += x;
            int u = rnd(0,n), v = rnd(u,n);
            assert(tree.query(u,v) == accumulate(expected.begin()+u, expected.begin()+v, 0LL));
        }

        vector<long long> weights(n);
        for (auto& x : weights) x = rnd(1,7);
        int days = rnd(1,n);
        long long capacity = *max_element(weights.begin(), weights.end());
        for (;; ++capacity) {
            int count = 1; long long load = 0;
            for (auto x : weights) { if (load + x > capacity) { ++count; load = 0; } load += x; }
            if (count <= days) break;
        }
        assert(binary::minCapacity(weights, days) == capacity);

        vector<pair<long long,long long>> intervals;
        for (int i = 0; i < n; ++i) { int l = rnd(0,8); intervals.emplace_back(l, l + rnd(1,5)); }
        int maxCount = 0;
        for (int mask = 0; mask < (1 << n); ++mask) {
            auto chosen = vector<pair<long long,long long>>{};
            for (int i = 0; i < n; ++i) if (mask & (1 << i)) chosen.push_back(intervals[i]);
            sort(chosen.begin(), chosen.end());
            bool ok = true;
            for (int i = 1; i < (int)chosen.size(); ++i) ok &= chosen[i-1].second <= chosen[i].first;
            if (ok) maxCount = max(maxCount, (int)chosen.size());
        }
        assert(greedy::maxMeetings(intervals) == maxCount);

        string text, pattern;
        for (int i = 0; i < n + 3; ++i) text += char('a' + rnd(0,2));
        for (int i = 0; i < k; ++i) pattern += char('a' + rnd(0,2));
        vector<int> starts;
        for (int i = 0; i + k <= (int)text.size(); ++i)
            if (text.substr(i,k) == pattern) starts.push_back(i);
        assert(strings::patternStarts(text, pattern) == starts);

        vector<pair<long long,long long>> points;
        for (int i = 0; i < max(n,2); ++i) points.emplace_back(rnd(-5,5), rnd(-5,5));
        long long closest = LLONG_MAX;
        for (int i = 0; i < (int)points.size(); ++i) for (int j = i+1; j < (int)points.size(); ++j) {
            long long x = points[i].first-points[j].first, y = points[i].second-points[j].second;
            closest = min(closest, x*x+y*y);
        }
        assert(divide::closestSquared(points) == closest);

        vector<long long> f(1 << k);
        for (auto& x : f) x = rnd(-4,4);
        auto zeta = bits::subsetZeta(f, k);
        for (int mask = 0; mask < (1 << k); ++mask) {
            long long sum = 0;
            for (int sub = mask;; sub = (sub-1)&mask) { sum += f[sub]; if (!sub) break; }
            assert(zeta[mask] == sum);
        }
        vector<long long> divisors{rnd(1,12),rnd(1,12),rnd(1,12)};
        int N = rnd(0,100), count = 0;
        for (int i = 1; i <= N; ++i)
            count += any_of(divisors.begin(), divisors.end(), [&](long long d) { return i % d == 0; });
        assert(combinatorics::countDivisible(N, divisors) == count);
    }

    for (int m = 2; m <= 50; ++m) for (int a = -60; a <= 60; ++a) {
        auto inv = number::modularInverse(a,m);
        assert(inv.has_value() == (gcd(a,m) == 1));
        if (inv) assert(((a * *inv) % m + m) % m == 1 && *inv >= 0 && *inv < m);
    }
    for (int trial = 0; trial < 100; ++trial) {
        int n = rnd(1, 7);
        vector<vector<int>> adj(n+1);
        vector<int> parent(n+1,1), depth(n+1);
        for (int v = 2; v <= n; ++v) {
            parent[v] = rnd(1,v-1); depth[v] = depth[parent[v]]+1;
            adj[v].push_back(parent[v]); adj[parent[v]].push_back(v);
        }
        trees::LCA lca(adj);
        for (int u = 1; u <= n; ++u) for (int v = 1; v <= n; ++v) {
            int x = u, y = v;
            while (depth[x] > depth[y]) x = parent[x];
            while (depth[y] > depth[x]) y = parent[y];
            while (x != y) { x = parent[x]; y = parent[y]; }
            assert(lca.query(u,v) == x);
        }

        vector<pair<int,int>> edges;
        vector<vector<bool>> reach(n, vector<bool>(n));
        vector<paths::Edge> weighted;
        const long long inf = 1000000;
        vector<vector<long long>> dist(n, vector<long long>(n,inf));
        for (int i = 0; i < n; ++i) dist[i][i] = 0;
        for (int u = 0; u < n; ++u) for (int v = 0; v < n; ++v) if (rnd(0,3) == 0) {
            edges.emplace_back(u,v); reach[u][v] = true;
            int w = rnd(-4,6); weighted.push_back({u,v,w}); dist[u][v] = min(dist[u][v], (long long)w);
        }
        for (int k = 0; k < n; ++k) for (int i = 0; i < n; ++i) for (int j = 0; j < n; ++j) {
            reach[i][j] = reach[i][j] || (reach[i][k] && reach[k][j]);
            if (dist[i][k] != inf && dist[k][j] != inf) dist[i][j] = min(dist[i][j], dist[i][k]+dist[k][j]);
        }
        bool cycle = false;
        for (int i = 0; i < n; ++i) cycle |= reach[i][i];
        auto order = graphs::topologicalOrder(n, edges);
        assert(order.has_value() == !cycle);
        if (order) {
            vector<int> pos(n);
            for (int i = 0; i < n; ++i) pos[order->at(i)] = i;
            for (auto [u,v] : edges) assert(pos[u] < pos[v]);
        }
        for (int source = 0; source < n; ++source) {
            auto result = paths::classifyDistances(n, weighted, source);
            for (int v = 0; v < n; ++v) {
                bool bad = false;
                for (int k = 0; k < n; ++k)
                    bad |= dist[source][k] != inf && dist[k][k] < 0 && dist[k][v] != inf;
                if (bad) assert(result[v].kind == paths::Distance::unbounded);
                else if (dist[source][v] == inf) assert(result[v].kind == paths::Distance::unreachable);
                else assert(result[v].kind == paths::Distance::finite && result[v].value == dist[source][v]);
            }
        }

        vector<dsu::Operation> ops;
        map<int,pair<int,int>> active;
        vector<bool> answers;
        int id = 0;
        for (int t = 0; t < 30; ++t) {
            int kind = rnd(0,2), u = rnd(0,n-1), v = rnd(0,n-1);
            if (kind == 0) { active[id] = {u,v}; ops.push_back({'+',id++,u,v}); }
            else if (kind == 1 && !active.empty()) {
                auto it = next(active.begin(), rnd(0,(int)active.size()-1));
                ops.push_back({'-',it->first,0,0}); active.erase(it);
            } else {
                ops.push_back({'?',0,u,v});
                vector<vector<int>> graph(n);
                for (auto [key, edge] : active) {
                    auto [a,b] = edge; graph[a].push_back(b); graph[b].push_back(a);
                }
                vector<int> todo{u}; vector<bool> seen(n); seen[u] = true;
                for (int i = 0; i < (int)todo.size(); ++i)
                    for (int w : graph[todo[i]]) if (!seen[w]) { seen[w] = true; todo.push_back(w); }
                answers.push_back(seen[v]);
            }
        }
        assert(dsu::dynamicConnectivity(n,ops) == answers);

        vector<long long> piles(n);
        for (auto& x : piles) x = rnd(1,6);
        function<long long(vector<long long>)> mergeAll = [&](vector<long long> p) {
            if (p.size() <= 1) return 0LL;
            long long best = LLONG_MAX;
            for (int i = 0; i+1 < (int)p.size(); ++i) {
                auto q = p; long long cost = q[i]+q[i+1];
                q[i] = cost; q.erase(q.begin()+i+1);
                best = min(best, cost+mergeAll(q));
            }
            return best;
        };
        assert(dp::minMergeCost(piles) == mergeAll(piles));
    }
    cout << "All 20 GNU C++17 study references passed deterministic differential tests.\n";
}
