// 2024-3 基建高手：T 分钟产出 Σ⌊T/a_i⌋ 件，二分答案求产出达到 k 的最少分钟数。
#include <iostream>
#include <vector>
using namespace std;

typedef long long ll;

// 验证时刻 T 的产出是否 ≥ k
bool check(const vector<int>& a, ll T, int k) {
    ll total = 0;
    for (int ai : a) {
        total += T / ai;
        if (total >= k) return true; // 提前终止，避免溢出
    }
    return total >= k;
}

int main() {
    int n, k;
    cin >> n >> k;
    vector<int> a(n);
    for (int i = 0; i < n; ++i) {
        cin >> a[i];
    }

    ll left = 0;
    ll right = 1e18; // 足够大的初始右边界
    ll ans = right;

    // 二分查找最小的 T
    while (left <= right) {
        ll mid = left + (right - left) / 2; // 避免溢出
        if (check(a, mid, k)) {
            ans = mid;
            right = mid - 1; // 尝试更小的 T
        } else {
            left = mid + 1; // T 太小，需要更大的 T
        }
    }

    cout << ans << endl;
    return 0;
}
