#include <bits/stdc++.h>
using namespace std;

// Require 1 <= k <= a.size().
vector<long long> windowMin(const vector<long long>& a, int k) {
    deque<int> q;
    vector<long long> out;
    for (int i = 0; i < (int)a.size(); ++i) {
        while (!q.empty() && q.front() <= i - k) q.pop_front();
        while (!q.empty() && a[q.back()] >= a[i]) q.pop_back();
        q.push_back(i);
        if (i + 1 >= k) out.push_back(a[q.front()]);
    }
    return out;
}
