#include <bits/stdc++.h>
using namespace std;

// Vertices are numbered 0 through n-1. Nullopt means a cycle exists.
optional<vector<int>> topologicalOrder(int n, const vector<pair<int,int>>& edges) {
    vector<vector<int>> adj(n);
    vector<int> indegree(n);
    for (auto [u, v] : edges) { adj[u].push_back(v); ++indegree[v]; }
    queue<int> ready;
    for (int u = 0; u < n; ++u) if (!indegree[u]) ready.push(u);
    vector<int> order;
    while (!ready.empty()) {
        int u = ready.front(); ready.pop();
        order.push_back(u);
        for (int v : adj[u]) if (--indegree[v] == 0) ready.push(v);
    }
    if ((int)order.size() != n) return nullopt;
    return order;
}
