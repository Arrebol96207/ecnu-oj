// 整数排序（参考实现；getline 解析恰好一行，位数降序、同位数数值升序）
#include <iostream>
#include <algorithm>
#include <string>
#include <vector>
using namespace std;

struct node {
    int num, size;
};

bool operator<(const node& x, const node& y) {
    if (x.size != y.size) return x.size > y.size;
    return x.num < y.num;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(0);

    string line;
    getline(cin, line);

    vector<node> as;
    size_t pos = 0;
    while (pos < line.size()) {
        while (pos < line.size() && line[pos] == ' ') pos++;
        if (pos >= line.size()) break;
        bool neg = false;
        if (line[pos] == '-') { neg = true; pos++; }
        long long b = 0;
        while (pos < line.size() && line[pos] >= '0' && line[pos] <= '9') {
            b = b * 10 + (line[pos] - '0');
            pos++;
        }
        int val = neg ? (int)-b : (int)b;
        int sz = 0, u = val;
        while (u) { u /= 10; sz++; }
        node nd;
        nd.num = val;
        nd.size = sz;
        as.push_back(nd);
    }

    sort(as.begin(), as.end());
    for (size_t i = 0; i < as.size(); i++) cout << as[i].num << " ";
    return 0;
}
