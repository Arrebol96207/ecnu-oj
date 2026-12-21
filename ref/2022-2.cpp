// Minimum_Sum（参考实现；对每个查询取区间本身排序后的中位数，再求绝对差之和）
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;
typedef long long ll;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int N;
    cin >> N;
    vector<ll> a(N);
    for (int i = 0; i < N; ++i) cin >> a[i];

    int Q;
    cin >> Q;
    while (Q--) {
        int l, r;
        cin >> l >> r;
        l--; r--;
        int len = r - l + 1;
        vector<ll> sub(a.begin() + l, a.begin() + r + 1);
        sort(sub.begin(), sub.end());
        ll median = sub[len / 2]; // 区间排序后第 floor(len/2) 位（0-based）
        ll res = 0;
        for (int i = 0; i < len; ++i)
            res += (sub[i] > median) ? (sub[i] - median) : (median - sub[i]);
        cout << res << '\n';
    }
    return 0;
}
