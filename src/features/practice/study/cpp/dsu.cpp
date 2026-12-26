#include <bits/stdc++.h>
using namespace std;

struct RollbackDSU {
    vector<int> parent, size;
    vector<tuple<int,int,int>> history;
    explicit RollbackDSU(int n) : parent(n), size(n, 1) {
        iota(parent.begin(), parent.end(), 0);
    }
    int find(int x) const { while (x != parent[x]) x = parent[x]; return x; }
    void unite(int u, int v) {
        u = find(u); v = find(v);
        if (u == v) return;
        if (size[u] < size[v]) swap(u, v);
        history.emplace_back(v, u, size[u]);
        parent[v] = u; size[u] += size[v];
    }
    void rollback(int snapshot) {
        while ((int)history.size() > snapshot) {
            auto [v, u, oldSize] = history.back(); history.pop_back();
            parent[v] = v; size[u] = oldSize;
        }
    }
};

// Operations use 0-based vertices. '+' adds a unique active edge ID,
// '-' removes that ID, '?' queries u and v. Removals must be valid.
struct Operation { char kind; int id, u, v; };
vector<bool> dynamicConnectivity(int n, const vector<Operation>& ops) {
    int q = (int)ops.size();
    if (!q) return {};
    vector<vector<pair<int,int>>> tree(4 * q);
    function<void(int,int,int,int,int,pair<int,int>)> add =
        [&](int node, int l, int r, int a, int b, pair<int,int> edge) {
            if (b <= l || r <= a) return;
            if (a <= l && r <= b) { tree[node].push_back(edge); return; }
            int m = (l + r) / 2;
            add(node * 2, l, m, a, b, edge);
            add(node * 2 + 1, m, r, a, b, edge);
        };
    map<int, tuple<int,int,int>> active;
    for (int t = 0; t < q; ++t) {
        auto [kind, id, u, v] = ops[t];
        if (kind == '+') active[id] = {t, u, v};
        if (kind == '-') {
            auto [start, a, b] = active.at(id);
            add(1, 0, q, start, t, {a, b});
            active.erase(id);
        }
    }
    for (auto [id, edge] : active) {
        auto [start, u, v] = edge;
        add(1, 0, q, start, q, {u, v});
    }
    RollbackDSU dsu(n);
    vector<bool> answers;
    function<void(int,int,int)> visit = [&](int node, int l, int r) {
        int snapshot = (int)dsu.history.size();
        for (auto [u, v] : tree[node]) dsu.unite(u, v);
        if (r - l == 1) {
            if (ops[l].kind == '?') answers.push_back(dsu.find(ops[l].u) == dsu.find(ops[l].v));
        } else {
            int m = (l + r) / 2;
            visit(node * 2, l, m); visit(node * 2 + 1, m, r);
        }
        dsu.rollback(snapshot);
    };
    visit(1, 0, q);
    return answers;
}
