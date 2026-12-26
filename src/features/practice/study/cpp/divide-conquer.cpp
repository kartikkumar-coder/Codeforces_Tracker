#include <bits/stdc++.h>
using namespace std;

// At least two points, coordinates in [-10^9, 10^9]. Return squared distance.
long long closestSquared(vector<pair<long long,long long>> points) {
    sort(points.begin(), points.end());
    vector<pair<long long,long long>> tmp(points.size());
    auto dist = [](auto a, auto b) {
        long long dx = a.first - b.first, dy = a.second - b.second;
        return dx*dx + dy*dy;
    };
    auto byY = [](auto a, auto b) {
        return a.second != b.second ? a.second < b.second : a.first < b.first;
    };
    function<long long(int,int)> solve = [&](int l, int r) -> long long {
        if (r - l <= 3) {
            long long best = LLONG_MAX;
            for (int i = l; i < r; ++i)
                for (int j = i + 1; j < r; ++j) best = min(best, dist(points[i], points[j]));
            sort(points.begin() + l, points.begin() + r, byY);
            return best;
        }
        int m = (l + r) / 2;
        long long splitX = points[m].first;
        long long best = min(solve(l, m), solve(m, r));
        merge(points.begin() + l, points.begin() + m, points.begin() + m, points.begin() + r,
              tmp.begin() + l, byY);
        copy(tmp.begin() + l, tmp.begin() + r, points.begin() + l);
        vector<pair<long long,long long>> strip;
        for (int i = l; i < r; ++i) {
            long long dx = points[i].first - splitX;
            if (dx * dx < best) strip.push_back(points[i]);
        }
        for (int i = 0; i < (int)strip.size(); ++i)
            for (int j = i + 1; j < (int)strip.size() && j <= i + 7; ++j) {
                long long dy = strip[j].second - strip[i].second;
                if (dy * dy >= best) break;
                best = min(best, dist(strip[i], strip[j]));
            }
        return best;
    };
    return solve(0, (int)points.size());
}
