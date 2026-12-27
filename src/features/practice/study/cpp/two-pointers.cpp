#include <bits/stdc++.h>
using namespace std;

// Values and K must be nonnegative.
int longestWindow(const vector<long long>& a, long long K) {
    int l = 0, best = 0;
    __int128 sum = 0; // A temporary window sum may exceed the budget's 64-bit range.
    for (int r = 0; r < (int)a.size(); ++r) {
        sum += a[r];
        while (sum > K) sum -= a[l++];
        best = max(best, r - l + 1);
    }
    return best;
}
