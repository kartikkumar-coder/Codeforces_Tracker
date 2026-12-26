#include <bits/stdc++.h>
using namespace std;

int maxMeetings(vector<pair<long long, long long>> meetings) {
    sort(meetings.begin(), meetings.end(), [](auto a, auto b) {
        return a.second != b.second ? a.second < b.second : a.first < b.first;
    });
    int count = 0;
    long long end = LLONG_MIN;
    for (auto [start, finish] : meetings) {
        if (start >= end) { ++count; end = finish; }
    }
    return count;
}
