#include <bits/stdc++.h>
using namespace std;

// Assumes all subset sums fit in long long.
vector<long long> subsetSums(const vector<long long>& a, int l, int r) {
    vector<long long> sums{0};
    for (int i = l; i < r; ++i) {
        int old = (int)sums.size();
        for (int j = 0; j < old; ++j) sums.push_back(sums[j] + a[i]);
    }
    return sums;
}

optional<long long> bestSubset(const vector<long long>& a, long long W) {
    int mid = (int)a.size() / 2;
    auto left = subsetSums(a, 0, mid);
    auto right = subsetSums(a, mid, (int)a.size());
    sort(right.begin(), right.end());
    optional<long long> best;
    for (long long x : left) {
        auto it = upper_bound(right.begin(), right.end(), (__int128)W - x);
        if (it == right.begin()) continue;
        long long candidate = x + *prev(it);
        if (!best || candidate > *best) best = candidate;
    }
    return best;
}
