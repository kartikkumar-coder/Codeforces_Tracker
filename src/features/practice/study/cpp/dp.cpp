#include <bits/stdc++.h>
using namespace std;

// Positive weights. Require n * sum(a) to fit in long long.
long long minMergeCost(const vector<long long>& a) {
    int n = (int)a.size();
    if (n <= 1) return 0;
    vector<long long> prefix(n + 1);
    for (int i = 0; i < n; ++i) prefix[i + 1] = prefix[i] + a[i];
    vector<vector<long long>> dp(n + 1, vector<long long>(n + 1));
    for (int len = 2; len <= n; ++len) {
        for (int l = 0; l + len <= n; ++l) {
            int r = l + len;
            dp[l][r] = LLONG_MAX;
            for (int k = l + 1; k < r; ++k)
                dp[l][r] = min(dp[l][r], dp[l][k] + dp[k][r] + prefix[r] - prefix[l]);
        }
    }
    return dp[0][n];
}
