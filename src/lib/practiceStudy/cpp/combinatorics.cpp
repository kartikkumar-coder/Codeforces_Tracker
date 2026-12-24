#include <bits/stdc++.h>
using namespace std;

// N <= 10^12, at most 20 positive divisors.
long long countDivisible(long long N, const vector<long long>& divisors) {
    int k = (int)divisors.size();
    long long answer = 0;
    function<void(int,long long,int)> visit = [&](int start, long long lcm, int used) {
        for (int i = start; i < k; ++i) {
            long long d = divisors[i], factor = lcm / gcd(lcm, d);
            if (factor > N / d) continue; // New LCM exceeds N.
            long long next = factor * d;
            answer += (used % 2 == 0 ? 1 : -1) * (N / next);
            visit(i + 1, next, used + 1);
        }
    };
    visit(0, 1, 0);
    return answer;
}
