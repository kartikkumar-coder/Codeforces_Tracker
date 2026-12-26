#include <bits/stdc++.h>
using namespace std;

struct Addition { int l, r; long long x; };

// Every update uses zero-based [l, r), including r == n.
vector<long long> batchAdd(const vector<long long>& a, const vector<Addition>& updates) {
    int n = (int)a.size();
    vector<long long> diff(n + 1, 0), out(n);
    for (int i = 0; i < n; ++i) diff[i] = a[i] - (i ? a[i - 1] : 0);
    for (auto [l, r, x] : updates) {
        diff[l] += x;
        diff[r] -= x;
    }
    long long current = 0;
    for (int i = 0; i < n; ++i) out[i] = current += diff[i];
    return out;
}
