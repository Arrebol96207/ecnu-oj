(() => {
  'use strict';

  // 内置生成器：stdin 读取 seed 与 round；round 决定规模模式（小 / 中 / 大 / 边界）。
  // 所有模板都使用 seed 初始化随机源，保证同一 seed+round 可复现。
  const R = String.raw;
  const GENERATORS = {
    generic: R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed * 0x9e3779b97f4a7c15ULL + 0x1234567ULL);
    // TODO: 按题目输入格式修改这里，例如输出一行 n 和 n 个整数。
    int n = 1 + rng() % 10;
    cout << n << "\n";
    for (int i = 0; i < n; ++i) cout << (int)(rng() % 1000) << (i + 1 == n ? '\n' : ' ');
    return 0;
}`,

    '2020a1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int T = mode == 0 ? 1 + rng() % 5 : mode == 1 ? 3 + rng() % 5 : mode == 2 ? 5 + rng() % 6 : 1 + rng() % 3;
    while (T--) {
        int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 50 + rng() % 200 : mode == 2 ? 500 + rng() % 401 : (rng() % 2 ? 1 : 900);
        int style = mode == 3 ? rng() % 3 : 0;
        cout << n << "\n";
        for (int i = 0; i < n; ++i) {
            int h = style == 0 ? (int)(rng() % (mode >= 2 ? 1000001 : 100)) : style == 1 ? 1000000 : 0;
            cout << h << (i + 1 == n ? '\n' : ' ');
        }
    }
    return 0;
}`,
    '2020a2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int T = mode == 0 ? 1 + rng() % 5 : mode == 1 ? 3 + rng() % 5 : mode == 2 ? 5 + rng() % 6 : 1 + rng() % 3;
    while (T--) {
        int N, M, K;
        if (mode == 0) { N = 1 + rng() % 30; M = 1 + rng() % min(N, 8); K = rng() % 8; }
        else if (mode == 1) { N = 100 + rng() % 301; M = 1 + rng() % min(N, 50); K = rng() % (N + 1); }
        else if (mode == 2) { N = 500 + rng() % 401; M = 200 + rng() % (N - 199); K = rng() % 901; }
        else { int pick = rng() % 3; if (pick == 0) { N = 1; M = 1; K = 0; } else if (pick == 1) { N = 900; M = 1; K = 0; } else { N = 900; M = 900; K = (rng() % 2 ? 0 : 900); } }
        vector<int> v(N); iota(v.begin(), v.end(), 1); shuffle(v.begin(), v.end(), rng); v.resize(M); sort(v.begin(), v.end());
        cout << N << " " << M << " " << K << "\n";
        for (int i = 0; i < M; ++i) cout << v[i] << (i + 1 == M ? '\n' : ' ');
    }
    return 0;
}`,
    '2020a3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    long long n, x, lim;
    if (mode == 0) { n = 1 + rng() % 30; x = (long long)(rng() % 41) - 20; lim = 20; }
    else if (mode == 1) { n = 100 + rng() % 901; x = (long long)(rng() % 2000000001ULL) - 1000000000LL; lim = 1000000000LL; }
    else if (mode == 2) { n = 5000 + rng() % 10001; x = (long long)(rng() % 2000000001ULL) - 1000000000LL; lim = 1000000000LL; }
    else { if (rng() % 2) { n = 1 + rng() % 2; lim = 1000000000LL; } else { n = 30000; lim = 1; } x = (rng() % 2) ? 1 : -1; }
    cout << n << " " << x << "\n";
    for (long long i = 0; i < n; ++i) {
        long long a;
        if (mode == 3) { if (lim == 1) a = rng() % 2; else { long long p[4] = {-1000000000LL, 1000000000LL, 0, 1}; a = p[rng() % 4]; } }
        else a = (long long)(rng() % (2 * (unsigned long long)lim + 1)) - lim;
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    return 0;
}`,
    '2020a4': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    const string cards = "0123456789JQKA";
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 100 + rng() % 201 : mode == 2 ? 800 + rng() % 201 : (rng() % 2 ? 1 : 1000);
    cout << n << "\n";
    while (n--) {
        int len = mode == 2 ? 20 : 1 + rng() % 20;
        string s;
        if (mode == 3) {
            int kind = rng() % 3;
            if (kind == 0) { while ((int)s.size() < len) s += char('0' + rng() % 10); }
            else if (kind == 1) { const string f = "JQKA"; while ((int)s.size() < len) s += f[rng() % 4]; }
            else s = string(len, rng() % 2 ? '0' : 'A');
        } else {
            while ((int)s.size() < len) s += cards[rng() % cards.size()];
        }
        cout << s << "\n";
    }
    return 0;
}`,
    '2020a5': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    if (mode == 0) { int len = 1 + rng() % 40; cout << char('1' + rng() % 9); for (int i = 1; i < len; ++i) cout << char('0' + rng() % 10); cout << "\n"; }
    else if (mode == 1) { int len = 90 + rng() % 11; cout << char('1' + rng() % 9); for (int i = 1; i < len; ++i) cout << char('0' + rng() % 10); cout << "\n"; }
    else if (mode == 2) { string s; const string pool = "039126"; for (int i = 0; i < 100; ++i) s += pool[rng() % pool.size()]; s[0] = '1' + rng() % 9; cout << s << "\n"; }
    else { int kind = rng() % 3; if (kind == 0) cout << char('1' + rng() % 9) << "\n"; else if (kind == 1) { cout << string(100, '9') << "\n"; } else { cout << "3" << string(98, '0') << "0\n"; } }
    return 0;
}`,
    '2020b1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    long long d = mode == 0 ? 10 + rng() % 200 : mode == 1 ? 100000 + rng() % 1000000 : mode == 2 ? 1000000000LL : (rng() % 2 ? 1 : 1000000000LL);
    int n = mode == 0 ? 1 + rng() % min(20LL, d) : mode == 1 ? 100 + rng() % 201 : mode == 2 ? 2000 : (rng() % 2 ? 1 : 2000);
    if (n > d) n = (int)d;
    cout << d << "\n" << n << "\n";
    set<long long> used;
    for (int i = 0; i < n; ++i) {
        long long k;
        do { k = d == 1 ? 0 : (long long)(rng() % (unsigned long long)d); } while (used.count(k));
        used.insert(k);
        long long v = mode == 3 ? (rng() % 2 ? 1 : 1000000000LL) : 1 + (long long)(rng() % 1000000000ULL);
        if (mode == 0) v = 1 + rng() % 100;
        cout << k << " " << v << "\n";
    }
    return 0;
}`,
    '2020b2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int len = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 200 + rng() % 601 : mode == 2 ? 2000 : (rng() % 2 ? 1 : 2000);
    string s; int alpha = mode == 0 ? 4 : 26;
    for (int i = 0; i < len; ++i) s += char('a' + rng() % alpha);
    if (mode == 3 && len > 1 && rng() % 2) s.assign(len, 'a');
    int q = mode == 0 ? 1 + rng() % 15 : mode == 1 ? 50 + rng() % 151 : 500;
    if (mode == 3) q = 1 + rng() % 500;
    cout << s << "\n" << q << "\n";
    while (q--) {
        int d = rng() % len, a = 1 + rng() % (len - d), c = 1 + rng() % (len - d);
        if (mode == 3 && rng() % 2) { a = 1; c = 1; d = len - 1; }
        cout << a << " " << a + d << " " << c << " " << c + d << "\n";
    }
    return 0;
}`,
    '2020b3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    long long lo = mode == 0 ? 10 : mode == 1 ? 1000 : mode == 2 ? 100000 : 10;
    long long hi = mode == 0 ? 999 : mode == 1 ? 99999 : mode == 2 ? 1000000 : 99;
    for (int tries = 0; tries < 10000; ++tries) {
        long long cand = lo + rng() % (hi - lo + 1);
        string s = to_string(cand), r = s; reverse(r.begin(), r.end());
        if (s == r) continue;
        long long x = cand; bool ok = false;
        for (int steps = 0; steps < 1000; ++steps) {
            long long t = x, rev = 0;
            while (t > 0) { rev = rev * 10 + t % 10; t /= 10; }
            if (rev == x) { ok = true; break; }
            x += rev; if (x >= 2000000000LL) break;
        }
        if (ok && x < 2000000000LL) { cout << cand << "\n"; return 0; }
    }
    cout << 12 << "\n"; return 0;
}`,
    '2020b4': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 100 + rng() % 301 : mode == 2 ? 1000 : (rng() % 2 ? 1 : 1000);
    int k = mode == 0 ? 1 + rng() % n : mode == 3 ? 1 : 1 + rng() % min(n, 100);
    if (k > min(n, 100)) k = min(n, 100);
    cout << n << " " << k << "\n";
    while (n--) {
        int r = mode == 3 ? (rng() % 2 ? 1 : 10000) : 1 + rng() % (mode == 0 ? 100 : 10000);
        int h = mode == 3 ? (rng() % 2 ? 1 : 10000) : 1 + rng() % (mode == 0 ? 100 : 10000);
        cout << r << " " << h << "\n";
    }
    return 0;
}`,
    '2020b5': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    long long xs[6] = {0, 1, 1000000000LL, 536870912LL, 999999999LL, 123456789LL};
    long long x = mode == 0 ? (long long)(rng() % 1000000001ULL) : xs[rng() % 6];
    int i = mode == 0 ? (int)(rng() % 31) : (int)((rng() % 3) * 15);
    int j = mode == 0 ? (int)(rng() % 31) : (int)((rng() % 3) * 15);
    if (mode == 3) { i = rng() % 2 ? 0 : 30; j = rng() % 2 ? 0 : 30; }
    cout << x << " " << i << " " << j << "\n";
    return 0;
}`,
    '2021-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int t = mode == 0 ? 1 + rng() % 2 : 3;
    cout << t << "\n";
    while (t--) {
        int n = mode == 0 ? 1 + rng() % 10 : (mode == 3 ? 1 + rng() % 2 : 15);
        cout << n << "\n";
        for (int i = 0; i < n; ++i) cout << 1 + rng() % (mode == 0 ? 30 : 100) << (i + 1 == n ? '\n' : ' ');
        int q = mode == 0 ? 1 + rng() % 8 : 30;
        cout << q << "\n";
        while (q--) {
            int target = mode == 0 ? (int)(rng() % 61) - 30 : (mode == 3 ? (rng() % 2 ? 2000 : -2000) : (int)(rng() % 4001) - 2000);
            cout << target << "\n";
        }
    }
    return 0;
}`,
    '2021-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int rows = mode == 0 ? 1 + rng() % 5 : mode == 3 ? (rng() % 2 ? 1 : 20) : 10 + rng() % 11;
    int cols = mode == 0 ? 1 + rng() % 5 : mode == 3 ? (rng() % 2 ? 1 : 20) : 10 + rng() % 11;
    vector<pair<int,int>> all;
    for (int i = 1; i <= rows; ++i) for (int j = 1; j <= cols; ++j) all.push_back({i, j});
    shuffle(all.begin(), all.end(), rng);
    int total = (int)all.size();
    int n = mode == 0 ? rng() % (total + 1) : mode == 1 ? rng() % (total + 1) : mode == 2 ? total : (rng() % 2 ? 0 : total);
    int k = mode == 0 ? rng() % 4 : mode == 3 ? (rng() % 2 ? 0 : 10) : rng() % 11;
    cout << rows << " " << cols << " " << n << " " << k << "\n";
    for (int i = 0; i < n; ++i) cout << all[i].first << " " << all[i].second << "\n";
    return 0;
}`,
    '2021-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int len = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 100 + rng() % 401 : mode == 2 ? 2000 : (rng() % 2 ? 1 : 2000);
    string s;
    if (mode == 3 && len > 1) s.assign(len, char('a' + rng() % 26));
    else for (int i = 0; i < len; ++i) s += char('a' + rng() % (mode == 0 ? 5 : 26));
    cout << s << "\n";
    return 0;
}`,
    '2021-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    long long n = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 100 + rng() % 401 : 2000;
    if (mode == 3) n = rng() % 2 ? 1 : 2000;
    long long S, a1, b;
    if (mode == 0) { S = 1 + rng() % 1000; a1 = rng() % 1000; b = rng() % 50; }
    else if (mode == 3) { S = rng() % 2 ? 1 : 100000000000000LL; a1 = rng() % 2 ? 0 : 1000000000LL; b = rng() % 2 ? 0 : 1000000000LL; }
    else { S = 1 + (long long)(rng() % 100000000000000ULL); a1 = rng() % 1000000001ULL; b = rng() % 1000000001ULL; }
    cout << n << " " << S << "\n" << a1 << " " << b << "\n";
    return 0;
}`,
    '2021-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 200 + rng() % 601 : 2000;
    if (mode == 3) n = rng() % 2 ? 1 : 2000;
    int q = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 50 + rng() % 151 : 500;
    if (mode == 3) q = 1 + rng() % 500;
    cout << n << "\n";
    for (int i = 0; i < n; ++i) {
        long long a = mode == 0 ? (long long)(rng() % 41) - 20 : (long long)(rng() % 2000000001ULL) - 1000000000LL;
        if (mode == 3 && n > 1) a = 1000000000LL;
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    cout << q << "\n";
    while (q--) {
        int l, r;
        if (mode == 3 && rng() % 2) { l = 1; r = n; }
        else { l = 1 + rng() % n; r = 1 + rng() % n; if (l > r) swap(l, r); }
        cout << l << " " << r << "\n";
    }
    return 0;
}`,
    '2022-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    long long n, x, lim;
    if (mode == 0) { n = 1 + rng() % 30; x = (long long)(rng() % 41) - 20; lim = 20; }
    else if (mode == 1) { n = 100 + rng() % 901; x = (long long)(rng() % 2000000001ULL) - 1000000000LL; lim = 1000000000LL; }
    else if (mode == 2) { n = 5000 + rng() % 10001; x = (long long)(rng() % 2000000001ULL) - 1000000000LL; lim = 1000000000LL; }
    else { if (rng() % 2) { n = 1 + rng() % 2; lim = 1000000000LL; } else { n = 30000; lim = 1; } x = (rng() % 2) ? 1 : -1; }
    cout << n << " " << x << "\n";
    for (long long i = 0; i < n; ++i) {
        long long a;
        if (mode == 3) { if (lim == 1) a = rng() % 2; else { long long p[4] = {-1000000000LL, 1000000000LL, 0, 1}; a = p[rng() % 4]; } }
        else a = (long long)(rng() % (2 * (unsigned long long)lim + 1)) - lim;
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    return 0;
}`,
    '2022-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 200 + rng() % 601 : 2000;
    if (mode == 3) n = rng() % 2 ? 1 : 2000;
    int q = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 50 + rng() % 151 : 500;
    if (mode == 3) q = 1 + rng() % 500;
    cout << n << "\n";
    for (int i = 0; i < n; ++i) {
        long long a = mode == 0 ? (long long)(rng() % 41) - 20 : (long long)(rng() % 2000000001ULL) - 1000000000LL;
        if (mode == 3 && n > 1) a = 1000000000LL;
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    cout << q << "\n";
    while (q--) {
        int l, r;
        if (mode == 3 && rng() % 2) { l = 1; r = n; }
        else { l = 1 + rng() % n; r = 1 + rng() % n; if (l > r) swap(l, r); }
        cout << l << " " << r << "\n";
    }
    return 0;
}`,
    '2022-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 200 + rng() % 601 : 2000;
    if (mode == 3) n = rng() % 2 ? 1 : 2000;
    for (int i = 0; i < n; ++i) {
        long long v;
        if (mode == 0) { v = (long long)(rng() % 201) - 100; if (v == 0) v = 1; }
        else if (mode == 3 && n > 1) v = (i % 2 ? 1000000000LL : -1000000000LL);
        else { v = (long long)(rng() % 2000000001ULL) - 1000000000LL; if (v == 0) v = 1000000000LL; }
        cout << v << (i + 1 == n ? '\n' : ' ');
    }
    return 0;
}`,
    '2022-4': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 8 : mode == 1 ? 20 + rng() % 61 : 200;
    int m = mode == 0 ? 1 + rng() % 8 : mode == 1 ? 20 + rng() % 61 : 200;
    if (mode == 3) { n = rng() % 2 ? 1 : 200; m = rng() % 2 ? 1 : 200; }
    long long K = mode == 0 ? 1 + rng() % (n * m) : (mode == 3 ? (rng() % 2 ? 1 : (long long)n * m) : 1 + rng() % ((long long)n * m));
    cout << n << " " << m << " " << K << "\n";
    for (int i = 0; i < n; ++i) {
        long long a = mode == 0 ? (long long)(rng() % 21) - 10 : (mode == 3 ? (rng() % 2 ? 1000000000LL : -1000000000LL) : (long long)(rng() % 2000000001ULL) - 1000000000LL);
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    for (int i = 0; i < m; ++i) {
        long long b = mode == 0 ? (long long)(rng() % 21) - 10 : (mode == 3 ? (rng() % 2 ? 1000000000LL : -1000000000LL) : (long long)(rng() % 2000000001ULL) - 1000000000LL);
        cout << b << (i + 1 == m ? '\n' : ' ');
    }
    return 0;
}`,
    '2022-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int edges[] = {1, 4, 9, 40, 90, 400, 900, 1994, 3999, 3888, 3444};
    int num = mode == 0 ? 1 + rng() % 3999 : edges[rng() % 11];
    cout << num << "\n";
    return 0;
}`,
    '2022-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    long long xs[6] = {0, 1, 1000000000LL, 536870912LL, 999999999LL, 123456789LL};
    long long x = mode == 0 ? (long long)(rng() % 1000000001ULL) : xs[rng() % 6];
    int i = mode == 0 ? (int)(rng() % 31) : (int)((rng() % 3) * 15);
    int j = mode == 0 ? (int)(rng() % 31) : (int)((rng() % 3) * 15);
    if (mode == 3) { i = rng() % 2 ? 0 : 30; j = rng() % 2 ? 0 : 30; }
    cout << x << " " << i << " " << j << "\n";
    return 0;
}`,
    '2023-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int edges[] = {1, 2, 3, 4, 5, 299, 300};
    int n = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 100 + rng() % 201 : mode == 2 ? 300 : edges[rng() % 7];
    cout << n << "\n";
    return 0;
}`,
    '2023-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int edges[] = {1, 2, 3, 4, 8, 16, 27, 97, 871, 999983, 1000000};
    int x = mode == 0 ? 1 + rng() % 100 : mode == 1 ? 1000 + rng() % 99001 : mode == 2 ? 900000 + rng() % 100001 : edges[rng() % 11];
    cout << x << "\n";
    return 0;
}`,
    '2023-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 200 + rng() % 601 : 2000;
    if (mode == 3) n = rng() % 2 ? 1 : 2000;
    cout << n << "\n";
    if (mode == 3 && n > 1) { for (int i = 0; i < n; ++i) cout << (i - n / 2) << "\n"; return 0; }
    set<long long> used;
    while ((int)used.size() < n) {
        long long v = mode == 0 ? (long long)(rng() % 401) - 200 : (long long)(rng() % 2000000001ULL) - 1000000000LL;
        used.insert(v);
    }
    for (long long v : used) cout << v << "\n";
    return 0;
}`,
    '2024-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 200 + rng() % 601 : 2000;
    int q = mode == 0 ? 1 + rng() % 15 : mode == 1 ? 200 + rng() % 601 : 2000;
    if (mode == 3) { n = rng() % 2 ? 1 : 2000; q = rng() % 2 ? 1 : 2000; }
    vector<int> p(n); iota(p.begin(), p.end(), 1); shuffle(p.begin(), p.end(), rng);
    cout << n << "\n";
    for (int i = 0; i < n; ++i) cout << p[i] << (i + 1 == n ? '\n' : ' ');
    cout << q << "\n";
    while (q--) cout << 1 + rng() % n << " " << 1 + rng() % n << "\n";
    return 0;
}`,
    '2024-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int T = mode == 0 ? 1 + rng() % 3 : mode == 1 ? 10 + rng() % 21 : 50;
    if (mode == 3) T = rng() % 2 ? 1 : 50;
    cout << T << "\n";
    while (T--) {
        int n = mode == 0 ? 1 + rng() % 6 : mode == 1 ? 6 + rng() % 7 : 12;
        if (mode == 3) n = rng() % 2 ? 1 : 12;
        long long l, r;
        if (mode == 0) { l = 1; r = 1 + rng() % 100; }
        else if (mode == 3) { l = rng() % 2 ? 1 : 1000000000000LL; r = rng() % 2 ? l : 1000000000000LL; if (r < l) swap(l, r); }
        else { l = 1 + (long long)(rng() % 1000000000000ULL); r = l + (long long)(rng() % (1000000000000LL - l + 1)); }
        cout << n << " " << l << " " << r << "\n";
        for (int i = 0; i < n; ++i) {
            long long a = mode == 0 ? 2 + rng() % 30 : (mode == 3 ? (rng() % 2 ? 2 : 1000000LL) : 2 + (long long)(rng() % 999999ULL));
            cout << a << (i + 1 == n ? '\n' : ' ');
        }
    }
    return 0;
}`,
    '2024-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 20 : mode == 1 ? 200 + rng() % 801 : 12000;
    if (mode == 3) n = rng() % 2 ? 1 : 5000;
    long long k = mode == 0 ? 1 + rng() % 50 : mode == 3 ? (rng() % 2 ? 1 : 1000000000LL) : 1 + (long long)(rng() % 1000000000ULL);
    cout << n << " " << k << "\n";
    for (int i = 0; i < n; ++i) {
        long long a = mode == 0 ? 1 + rng() % 100 : (mode == 3 && n > 1 ? 1000000000LL : 1 + (long long)(rng() % 1000000000ULL));
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    return 0;
}`,
    '2025-1': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 100 + rng() % 401 : 1000;
    if (mode == 3) n = rng() % 2 ? 1 : 1000;
    int m = mode == 0 ? 1 + rng() % 4 : mode == 1 ? 10 + rng() % 11 : mode == 2 ? 50 : (rng() % 2 ? 1 : 50);
    cout << n << "\n";
    for (int i = 0; i < n; ++i) cout << 1 + rng() % (mode == 0 ? 100 : 1000000) << (i + 1 == n ? '\n' : ' ');
    cout << m << "\n";
    bool dense = m <= 4 && mode != 3;
    vector<vector<int>> A(m, vector<int>(m, 0));
    if (dense) for (int i = 0; i < m; ++i) for (int j = 0; j < m; ++j) A[i][j] = (int)(rng() % 201) - 100;
    else {
        for (int i = 0; i < m; ++i) {
            A[i][i] = (mode == 3 && rng() % 2) ? -1 : 1;
            for (int j = i + 1; j < m; ++j) A[i][j] = (int)(rng() % 201) - 100;
        }
    }
    for (int i = 0; i < m; ++i) {
        for (int j = 0; j < m; ++j) cout << A[i][j] << (j + 1 == m ? '\n' : ' ');
    }
    return 0;
}`,
    '2025-2': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 100 + rng() % 401 : 1000;
    if (mode == 3) n = rng() % 2 ? 1 : 1000;
    const vector<string> cards = {"3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"};
    cout << n << "\n";
    for (int i = 0; i < n; ++i) {
        string a = cards[rng() % cards.size()], b = cards[rng() % cards.size()], c = cards[rng() % cards.size()];
        if (mode == 3 && rng() % 2) { a = b = c = cards[rng() % cards.size()]; }
        cout << "p" << i << " " << a << " " << b << " " << c << "\n";
    }
    return 0;
}`,
    '2025-3': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 2 + rng() % 14 : mode == 1 ? 50 + rng() % 151 : 1000;
    if (mode == 3) n = rng() % 2 ? 2 : 1000;
    long long maxm = 1LL * n * (n - 1) / 2;
    int m = mode == 0 ? (n - 1) + rng() % (maxm - (n - 1) + 1) : mode == 1 ? (n - 1) + rng() % (min(3000LL, maxm) - (n - 1) + 1) : (mode == 2 ? 3000 : n - 1);
    if (mode == 3 && n == 1000 && rng() % 2) m = 999;
    set<pair<int,int>> used; vector<tuple<int,int,int>> edges;
    for (int i = 2; i <= n; ++i) { edges.push_back({i, i - 1, 0}); used.insert({i - 1, i}); }
    while ((int)edges.size() < m) {
        int u = 1 + rng() % n, v = 1 + rng() % n; if (u == v) continue;
        if (!used.insert({min(u, v), max(u, v)}).second) continue;
        edges.push_back({u, v, 0});
    }
    for (auto &e : edges) {
        int w = mode == 0 ? (int)(rng() % 20) : mode == 3 ? (rng() % 2 ? 0 : 1000000000) : (int)(rng() % 1000000001ULL);
        get<2>(e) = w;
    }
    shuffle(edges.begin(), edges.end(), rng);
    cout << n << " " << edges.size() << "\n";
    for (auto &e : edges) cout << get<0>(e) << " " << get<1>(e) << " " << get<2>(e) << "\n";
    return 0;
}`,
    '2025-4': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 1 + rng() % 30 : mode == 1 ? 100 + rng() % 901 : 20000;
    if (mode == 3) n = rng() % 2 ? 1 : 20000;
    cout << n << "\n";
    for (int i = 0; i < n; ++i) {
        long long a;
        if (mode == 0) a = 1 + rng() % 50;
        else if (mode == 1) a = 1 + (long long)(rng() % 1000000000ULL);
        else if (mode == 2) a = 1 + rng() % 1000;
        else a = (n == 1) ? 1000000000LL : i + 1;
        cout << a << (i + 1 == n ? '\n' : ' ');
    }
    return 0;
}`,
    '2025-5': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int T = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 100 + rng() % 201 : 500;
    if (mode == 3) T = 1 + rng() % 500;
    cout << T << "\n";
    unsigned long long edges[] = {0ULL, 1ULL, 2ULL, 2147483648ULL, 4294967295ULL, 16777215ULL, 267390960ULL};
    for (int i = 0; i < T; ++i) {
        unsigned long long x = mode == 3 ? edges[rng() % 7] : rng() % 4294967296ULL;
        cout << x << "\n";
    }
    return 0;
}`,
    '2025-6': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937_64 rng(seed); int mode = (round - 1) % 4;
    int T = mode == 0 ? 1 + rng() % 10 : mode == 1 ? 100 + rng() % 201 : 500;
    if (mode == 3) T = 1 + rng() % 500;
    cout << T << "\n";
    unsigned long long edges[] = {0ULL, 1ULL, 2ULL, 2147483648ULL, 4294967295ULL, 16777215ULL, 267390960ULL};
    for (int i = 0; i < T; ++i) {
        unsigned long long x = mode == 3 ? edges[rng() % 7] : rng() % 4294967296ULL;
        cout << x << "\n";
    }
    return 0;
}`,
    '2025-7': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 2 + rng() % 14 : mode == 1 ? 50 + rng() % 151 : 1000;
    if (mode == 3) n = rng() % 2 ? 2 : 1000;
    long long maxm = 1LL * n * (n - 1) / 2;
    int m = mode == 0 ? (n - 1) + rng() % (maxm - (n - 1) + 1) : mode == 1 ? (n - 1) + rng() % (min(3000LL, maxm) - (n - 1) + 1) : (mode == 2 ? 3000 : n - 1);
    if (mode == 3 && n == 1000 && rng() % 2) m = 999;
    int c = mode == 0 ? 1 + rng() % 10 : mode == 3 ? (rng() % 2 ? 1 : 100) : 1 + rng() % 100;
    cout << n << " " << m << " " << c << "\n";
    for (int i = 0; i < n; ++i) {
        long long cost = mode == 0 ? 1 + rng() % 100 : (mode == 3 ? (rng() % 2 ? 1 : 1000000000LL) : 1 + (long long)(rng() % 1000000000ULL));
        cout << cost << (i + 1 == n ? '\n' : ' ');
    }
    set<pair<int,int>> used; vector<tuple<int,int,long long>> edges;
    for (int i = 2; i <= n; ++i) { edges.push_back({i, i - 1, 0}); used.insert({i - 1, i}); }
    while ((int)edges.size() < m) {
        int u = 1 + rng() % n, v = 1 + rng() % n; if (u == v) continue;
        if (!used.insert({min(u, v), max(u, v)}).second) continue;
        edges.push_back({u, v, 0});
    }
    for (auto &e : edges) {
        long long w = mode == 0 ? 1 + rng() % 100 : mode == 3 ? (rng() % 2 ? 1 : 1000000000LL) : 1 + (long long)(rng() % 1000000000ULL);
        get<2>(e) = w;
    }
    shuffle(edges.begin(), edges.end(), rng);
    for (auto &e : edges) cout << get<0>(e) << " " << get<1>(e) << " " << get<2>(e) << "\n";
    return 0;
}`,
    '2025-8': R`#include <bits/stdc++.h>
using namespace std;
int main(){
    unsigned long long seed = 1; int round = 1; cin >> seed >> round;
    mt19937 rng(seed); int mode = (round - 1) % 4;
    int n = mode == 0 ? 2 + rng() % 8 : mode == 1 ? 15 + rng() % 11 : 30;
    int m = mode == 0 ? 2 + rng() % 8 : mode == 1 ? 15 + rng() % 11 : 30;
    if (mode == 3) { if (rng() % 2) { n = 1; m = 2; } else { n = 30; m = 30; } }
    vector<string> g(n, string(m, '.'));
    int kind = mode == 3 ? rng() % 3 : 0;
    if (mode != 3 || kind == 2) { for (int i = 0; i < n; ++i) for (int j = 0; j < m; ++j) if (rng() % (mode == 0 ? 5 : 4) == 0) g[i][j] = '#'; }
    else if (kind == 1) { for (int i = 0; i < n; ++i) for (int j = 0; j < m; ++j) g[i][j] = '#'; }
    int sx, sy, ex, ey;
    if (n == 1 && m == 2) { sx = 1; sy = 1; ex = 1; ey = 2; }
    else { sx = 1 + rng() % n; sy = 1 + rng() % m; do { ex = 1 + rng() % n; ey = 1 + rng() % m; } while (ex == sx && ey == sy); }
    g[sx - 1][sy - 1] = g[ex - 1][ey - 1] = '.';
    cout << n << " " << m << "\n";
    for (auto &s : g) cout << s << "\n";
    cout << sx << " " << sy << " " << ex << " " << ey << "\n";
    return 0;
}`
  };

  function generatorTemplate(id) {
    return GENERATORS[id] || GENERATORS.generic;
  }

  const api = { GENERATORS, generatorTemplate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJStressGenerators = api;
})();
