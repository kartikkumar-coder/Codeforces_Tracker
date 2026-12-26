#include <bits/stdc++.h>
using namespace std;

// The pattern is nonempty. Return zero-based starts, including overlaps.
vector<int> patternStarts(const string& text, const string& pattern) {
    if (pattern.empty()) return {};
    int m = (int)pattern.size();
    vector<int> pi(m), starts;
    for (int i = 1, j = 0; i < m; ++i) {
        while (j && pattern[i] != pattern[j]) j = pi[j - 1];
        if (pattern[i] == pattern[j]) ++j;
        pi[i] = j;
    }
    for (int i = 0, j = 0; i < (int)text.size(); ++i) {
        while (j && text[i] != pattern[j]) j = pi[j - 1];
        if (text[i] == pattern[j]) ++j;
        if (j == m) {
            starts.push_back(i - m + 1);
            j = pi[j - 1];
        }
    }
    return starts;
}
