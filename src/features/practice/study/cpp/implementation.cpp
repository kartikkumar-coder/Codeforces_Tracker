#include <bits/stdc++.h>
using namespace std;

struct Event {
    long long time, amount;
    bool reset;
};

long long replay(vector<Event> events) {
    // Stable sorting preserves input order among events of the same kind.
    stable_sort(events.begin(), events.end(), [](const Event& a, const Event& b) {
        if (a.time != b.time) return a.time < b.time;
        return a.reset > b.reset;
    });
    long long balance = 0;
    for (const Event& e : events) {
        if (e.reset) balance = 0;
        else balance += e.amount;
    }
    return balance;
}
