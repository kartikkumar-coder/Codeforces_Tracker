#include <bits/stdc++.h>
using namespace std;

// Positive weights, nonempty input and D >= 1.
long long minCapacity(const vector<long long>& a, int D) {
    long long lo = *max_element(a.begin(), a.end());
    long long hi = accumulate(a.begin(), a.end(), 0LL);
    auto feasible = [&](long long cap) {
        int days = 1;
        long long load = 0;
        for (long long x : a) {
            if (load > cap - x) { ++days; load = 0; }
            load += x;
        }
        return days <= D;
    };
    while (lo < hi) {
        long long mid = lo + (hi - lo) / 2;
        if (feasible(mid)) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
