#include <bits/stdc++.h>
using namespace std;

// Return the inverse in [0, m), or nullopt. Require m >= 2.
optional<long long> modularInverse(long long a, long long m) {
    a %= m;
    if (a < 0) a += m;
    function<tuple<long long, __int128, __int128>(long long, long long)> extended =
        [&](long long x, long long y) -> tuple<long long, __int128, __int128> {
            if (y == 0) return {x, 1, 0};
            auto [g, p, q] = extended(y, x % y);
            return {g, q, p - (__int128)(x / y) * q};
        };
    auto [g, x, y] = extended(a, m);
    (void)y;
    if (g != 1) return nullopt;
    return (long long)((x % m + m) % m);
}
