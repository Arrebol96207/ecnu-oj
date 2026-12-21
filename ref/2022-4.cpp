// 乘法（参考实现；按乘积值二分 + 计数不小于 mid 的乘积个数，定位第 K 大）
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;
typedef long long ll;

// 统计所有乘积中 >= mid 的数量
ll count_ge(const vector<ll>& A, const vector<ll>& B_sorted, ll mid) {
    ll cnt = 0;
    int m = (int)B_sorted.size();
    for (ll a : A) {
        if (a > 0) {
            // a>0：乘积>=mid 等价 b>=mid/a，找最左侧满足 a*b>=mid 的位置
            int l = 0, r = m - 1, pos = m;
            while (l <= r) {
                int mid_b = (l + r) / 2;
                if (a * B_sorted[mid_b] >= mid) { pos = mid_b; r = mid_b - 1; }
                else l = mid_b + 1;
            }
            cnt += (m - pos);
        } else if (a < 0) {
            // a<0：不等号反向，找最右侧满足 a*b>=mid 的位置
            int l = 0, r = m - 1, pos = -1;
            while (l <= r) {
                int mid_b = (l + r) / 2;
                if (a * B_sorted[mid_b] >= mid) { pos = mid_b; l = mid_b + 1; }
                else r = mid_b - 1;
            }
            cnt += (pos + 1);
        } else {
            // a=0：乘积恒为 0，仅当 mid<=0 时全部满足
            if (mid <= 0) cnt += m;
        }
    }
    return cnt;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m;
    ll K;
    cin >> n >> m >> K;

    vector<ll> A(n), B(m);
    for (int i = 0; i < n; ++i) cin >> A[i];
    for (int i = 0; i < m; ++i) cin >> B[i];

    sort(B.begin(), B.end());

    ll min_val = (ll)4e18, max_val = -(ll)4e18;
    for (ll a : A) {
        for (ll b : B) {
            ll prod = a * b;
            min_val = min(min_val, prod);
            max_val = max(max_val, prod);
        }
    }

    // 找最大的 v 使 count_ge(v) >= K，即为第 K 大
    ll left = min_val, right = max_val, ans = min_val;
    while (left <= right) {
        ll mid = left + (right - left) / 2;
        ll cnt = count_ge(A, B, mid);
        if (cnt >= K) { ans = mid; left = mid + 1; }
        else right = mid - 1;
    }

    cout << ans << endl;
    return 0;
}
