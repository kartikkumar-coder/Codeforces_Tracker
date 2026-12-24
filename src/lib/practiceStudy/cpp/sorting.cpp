#include <bits/stdc++.h>
using namespace std;

long long countInversions(vector<long long> a) {
    vector<long long> tmp(a.size());
    function<long long(int, int)> solve = [&](int l, int r) -> long long {
        if (r - l <= 1) return 0;
        int m = l + (r - l) / 2;
        long long count = solve(l, m) + solve(m, r);
        int i = l, j = m, k = l;
        while (i < m && j < r) {
            if (a[i] <= a[j]) tmp[k++] = a[i++];
            else {
                tmp[k++] = a[j++];
                count += m - i;
            }
        }
        while (i < m) tmp[k++] = a[i++];
        while (j < r) tmp[k++] = a[j++];
        copy(tmp.begin() + l, tmp.begin() + r, a.begin() + l);
        return count;
    };
    return solve(0, (int)a.size());
}
