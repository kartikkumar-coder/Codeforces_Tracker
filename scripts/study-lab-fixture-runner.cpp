// Verifies the public lab fixtures against the independently tested C++ references.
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

vector<long long> readValues(int n) {
    vector<long long> a(n);
    for (auto& x : a) cin >> x;
    return a;
}
template<class T> void printValues(const vector<T>& a) {
    if (a.empty()) { cout << "NONE\n"; return; }
    for (size_t i = 0; i < a.size(); ++i) cout << (i ? " " : "") << a[i];
    cout << '\n';
}
string wideString(__int128 x) {
    if (x == 0) return "0";
    bool negative = x < 0;
    if (negative) x = -x;
    string s;
    while (x) { s += char('0' + x % 10); x /= 10; }
    if (negative) s += '-';
    reverse(s.begin(), s.end());
    return s;
}
int main(int argc, char** argv) {
    if (argc != 2) return 2;
    string topic = argv[1];
    int n, q;
    if (topic == "implementation") {
        cin >> n;
        vector<implementation::Event> events;
        while (n--) {
            long long t, x; char kind; cin >> t >> kind >> x;
            events.push_back({t, x, kind == 'R'});
        }
        cout << implementation::replay(events) << '\n';
    } else if (topic == "brute-force") {
        long long w; cin >> n >> w;
        auto answer = brute::bestSubset(readValues(n), w);
        if (answer) cout << *answer << '\n'; else cout << "NONE\n";
    } else if (topic == "sorting") {
        cin >> n; cout << sorting::countInversions(readValues(n)) << '\n';
    } else if (topic == "prefix-sums") {
        cin >> n >> q; auto a = readValues(n); vector<prefix::Addition> updates;
        while (q--) { int l, r; long long x; cin >> l >> r >> x; updates.push_back({l, r, x}); }
        printValues(prefix::batchAdd(a, updates));
    } else if (topic == "two-pointers") {
        long long k; cin >> n >> k; cout << pointers::longestWindow(readValues(n), k) << '\n';
    } else if (topic == "binary-search") {
        int days; cin >> n >> days; cout << binary::minCapacity(readValues(n), days) << '\n';
    } else if (topic == "greedy") {
        cin >> n; vector<pair<long long,long long>> meetings;
        while (n--) { long long l, r; cin >> l >> r; meetings.emplace_back(l, r); }
        cout << greedy::maxMeetings(meetings) << '\n';
    } else if (topic == "data-structures") {
        int k; cin >> n >> k; printValues(structures::windowMin(readValues(n), k));
    } else if (topic == "backtracking") {
        int target; cin >> n >> target; vector<int> a(n); for (int& x : a) cin >> x;
        cout << (backtrack::subsetWitness(a, target) ? "YES" : "NO") << '\n';
    } else if (topic == "number-theory") {
        long long a, m; cin >> a >> m; auto inverse = number::modularInverse(a, m);
        if (inverse) cout << *inverse << '\n'; else cout << "NONE\n";
    } else if (topic == "strings") {
        string text, pattern; cin >> text >> pattern; printValues(strings::patternStarts(text, pattern));
    } else if (topic == "graphs") {
        cin >> n >> q; vector<pair<int,int>> edges;
        while (q--) { int u, v; cin >> u >> v; edges.emplace_back(u - 1, v - 1); }
        auto order = graphs::topologicalOrder(n, edges);
        if (!order) cout << "CYCLE\n";
        else { for (int& x : *order) ++x; printValues(*order); }
    } else if (topic == "trees") {
        cin >> n >> q; vector<vector<int>> adj(n + 1);
        for (int i = 1; i < n; ++i) { int u, v; cin >> u >> v; adj[u].push_back(v); adj[v].push_back(u); }
        trees::LCA tree(adj);
        while (q--) { int u, v; cin >> u >> v; cout << tree.query(u, v) << '\n'; }
    } else if (topic == "shortest-paths") {
        int s; cin >> n >> q >> s; vector<paths::Edge> edges;
        while (q--) { int u, v; long long w; cin >> u >> v >> w; edges.push_back({u - 1, v - 1, w}); }
        auto result = paths::classifyDistances(n, edges, s - 1);
        for (int i = 0; i < n; ++i) {
            if (i) cout << ' ';
            if (result[i].kind == paths::Distance::unreachable) cout << "INF";
            else if (result[i].kind == paths::Distance::unbounded) cout << "-INF";
            else cout << wideString(result[i].value);
        }
        cout << '\n';
    } else if (topic == "dsu") {
        cin >> n >> q; vector<dsu::Operation> ops;
        while (q--) {
            char kind; int id = 0, u = 0, v = 0; cin >> kind;
            if (kind == '+') { cin >> id >> u >> v; --u; --v; }
            else if (kind == '-') cin >> id;
            else { cin >> u >> v; --u; --v; }
            ops.push_back({kind, id, u, v});
        }
        for (bool connected : dsu::dynamicConnectivity(n, ops)) cout << (connected ? "YES" : "NO") << '\n';
    } else if (topic == "dp") {
        cin >> n; cout << dp::minMergeCost(readValues(n)) << '\n';
    } else if (topic == "bitmasks") {
        cin >> n; printValues(bits::subsetZeta(readValues(1 << n), n));
    } else if (topic == "combinatorics") {
        long long limit; cin >> limit >> n; cout << combinatorics::countDivisible(limit, readValues(n)) << '\n';
    } else if (topic == "segment-tree") {
        cin >> n >> q; segment::RangeAddSum tree(readValues(n));
        while (q--) {
            char kind; int l, r; cin >> kind >> l >> r;
            if (kind == '+') { long long x; cin >> x; tree.add(l, r, x); }
            else cout << tree.query(l, r) << '\n';
        }
    } else if (topic == "divide-conquer") {
        cin >> n; vector<pair<long long,long long>> points(n);
        for (auto& [x, y] : points) cin >> x >> y;
        cout << divide::closestSquared(points) << '\n';
    } else return 2;
    return cin.fail() ? 3 : 0;
}
