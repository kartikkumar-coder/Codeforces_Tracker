#include <bits/stdc++.h>
using namespace std;

// Vertices are numbered 1 through n. Root is 1.
struct LCA {
    int levels;
    vector<int> depth;
    vector<vector<int>> up;
    explicit LCA(const vector<vector<int>>& adj) {
        int n = (int)adj.size() - 1;
        levels = 1;
        while ((1LL << levels) <= n) ++levels;
        depth.assign(n + 1, 0);
        up.assign(levels, vector<int>(n + 1, 1));
        vector<int> order{1};
        for (int i = 0; i < (int)order.size(); ++i) {
            int u = order[i];
            for (int v : adj[u]) if (v != up[0][u]) {
                up[0][v] = u;
                depth[v] = depth[u] + 1;
                order.push_back(v);
            }
        }
        for (int j = 1; j < levels; ++j)
            for (int v = 1; v <= n; ++v) up[j][v] = up[j - 1][up[j - 1][v]];
    }
    int query(int u, int v) const {
        if (depth[u] < depth[v]) swap(u, v);
        int delta = depth[u] - depth[v];
        for (int j = 0; j < levels; ++j) if (delta & (1 << j)) u = up[j][u];
        if (u == v) return u;
        for (int j = levels - 1; j >= 0; --j)
            if (up[j][u] != up[j][v]) { u = up[j][u]; v = up[j][v]; }
        return up[0][u];
    }
};
