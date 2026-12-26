#include <bits/stdc++.h>
using namespace std;

// f has length 2^n. The sum of all entries must fit in long long.
vector<long long> subsetZeta(vector<long long> f, int n) {
    for (int b = 0; b < n; ++b)
        for (int mask = 0; mask < (1 << n); ++mask)
            if (mask & (1 << b)) f[mask] += f[mask ^ (1 << b)];
    return f;
}
