#include <bits/stdc++.h>
using namespace std;

// Nonnegative values and target; each position may be used once.
optional<vector<int>> subsetWitness(const vector<int>& a, int target) {
    int n = (int)a.size();
    vector<vector<signed char>> memo(n, vector<signed char>(target + 1, -1));
    function<bool(int, int)> can = [&](int i, int s) {
        if (s == 0) return true;
        if (i == n || s < 0) return false;
        signed char& cached = memo[i][s];
        if (cached != -1) return cached != 0;
        cached = can(i + 1, s) || can(i + 1, s - a[i]);
        return cached != 0;
    };
    if (!can(0, target)) return nullopt;
    vector<int> chosen;
    int s = target;
    for (int i = 0; i < n && s > 0; ++i) {
        if (can(i + 1, s)) continue;
        chosen.push_back(i);
        s -= a[i];
    }
    return chosen; // Original indices.
}
