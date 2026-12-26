#include <bits/stdc++.h>
using namespace std;

struct Edge { int u, v; long long w; };
struct Distance {
    enum Kind { unreachable, finite, unbounded } kind;
    __int128 value;
};

// Vertices are numbered 0 through n-1. Wide intermediates handle negative cycles.
vector<Distance> classifyDistances(int n, const vector<Edge>& edges, int source) {
    const __int128 INF = (__int128)1 << 120;
    vector<__int128> dist(n, INF);
    vector<vector<int>> adj(n);
    for (auto e : edges) adj[e.u].push_back(e.v);
    dist[source] = 0;
    for (int i = 0; i < n - 1; ++i) {
        bool changed = false;
        for (auto e : edges) if (dist[e.u] != INF && dist[e.u] + e.w < dist[e.v]) {
            dist[e.v] = dist[e.u] + e.w;
            changed = true;
        }
        if (!changed) break;
    }
    vector<bool> bad(n);
    queue<int> q;
    for (auto e : edges) if (dist[e.u] != INF && dist[e.u] + e.w < dist[e.v] && !bad[e.v]) {
        bad[e.v] = true; q.push(e.v);
    }
    while (!q.empty()) {
        int u = q.front(); q.pop();
        for (int v : adj[u]) if (!bad[v]) { bad[v] = true; q.push(v); }
    }
    vector<Distance> result(n);
    for (int i = 0; i < n; ++i) {
        if (bad[i]) result[i] = {Distance::unbounded, 0};
        else if (dist[i] == INF) result[i] = {Distance::unreachable, 0};
        else result[i] = {Distance::finite, dist[i]};
    }
    return result;
}
