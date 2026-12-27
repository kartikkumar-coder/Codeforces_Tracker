#include <bits/stdc++.h>
using namespace std;

struct Addition { int l, r; long long x; };

// Every update uses zero-based [l, r), including r == n. Final values must fit in long long.
vector<long long> batchAdd(const vector<long long>& a, const vector<Addition>& updates) {
    int n = (int)a.size();
    vector<__int128> diff(n + 1, 0);
    vector<long long> out(n);
    for (int i = 0; i < n; ++i) diff[i] = (__int128)a[i] - (i ? a[i - 1] : 0);
    for (auto [l, r, x] : updates) {
        diff[l] += x;
        diff[r] -= x;
    }
    __int128 current = 0;
    for (int i = 0; i < n; ++i) { current += diff[i]; out[i] = (long long)current; }
    return out;
}
