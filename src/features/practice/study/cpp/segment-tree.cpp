#include <bits/stdc++.h>
using namespace std;

// All sums, products of additions by lengths, and accumulated tags must fit in long long.
struct RangeAddSum {
    int n;
    vector<long long> sum, lazy;
    explicit RangeAddSum(const vector<long long>& a)
        : n((int)a.size()), sum(4 * n), lazy(4 * n) { if (n) build(1, 0, n, a); }
    void build(int p, int l, int r, const vector<long long>& a) {
        if (r - l == 1) { sum[p] = a[l]; return; }
        int m = (l + r) / 2;
        build(2*p, l, m, a); build(2*p+1, m, r, a);
        sum[p] = sum[2*p] + sum[2*p+1];
    }
    void apply(int p, int len, long long x) { sum[p] += x * len; lazy[p] += x; }
    void push(int p, int l, int r) {
        int m = (l + r) / 2;
        apply(2*p, m-l, lazy[p]); apply(2*p+1, r-m, lazy[p]);
        lazy[p] = 0;
    }
    void add(int p, int l, int r, int a, int b, long long x) {
        if (b <= l || r <= a) return;
        if (a <= l && r <= b) { apply(p, r-l, x); return; }
        push(p, l, r);
        int m = (l + r) / 2;
        add(2*p, l, m, a, b, x); add(2*p+1, m, r, a, b, x);
        sum[p] = sum[2*p] + sum[2*p+1];
    }
    long long query(int p, int l, int r, int a, int b) {
        if (b <= l || r <= a) return 0;
        if (a <= l && r <= b) return sum[p];
        push(p, l, r);
        int m = (l + r) / 2;
        return query(2*p, l, m, a, b) + query(2*p+1, m, r, a, b);
    }
    void add(int l, int r, long long x) { add(1, 0, n, l, r, x); }
    long long query(int l, int r) { return query(1, 0, n, l, r); }
};
