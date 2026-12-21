// 2024-2 计数问题：容斥原理求 [l,r] 中能被至少一个 ai 整除的数的个数。
// 枚举非空子集，子集 LCM 超过 r 直接剪枝避免溢出；奇加偶减。
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;
typedef long long ll;

// 计算两数的最大公约数（GCD）
ll gcd(ll a, ll b) {
    while (b) {
        a %= b;
        swap(a, b);
    }
    return a;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int T;
    cin >> T;
    while (T--) {
        int n;
        ll l, r;
        cin >> n >> l >> r;
        vector<ll> a(n);
        for (int i = 0; i < n; ++i) {
            cin >> a[i];
        }

        ll ans = 0;
        // 遍历所有非空子集（mask 从 1 到 (1<<n)-1）
        for (int mask = 1; mask < (1 << n); ++mask) {
            ll current_lcm = 1;
            int subset_size = __builtin_popcount(mask); // 子集大小
            bool overflow = false;

            // 计算当前子集的 LCM
            for (int i = 0; i < n; ++i) {
                if (mask & (1 << i)) { // 第 i 个元素在子集中
                    ll g = gcd(current_lcm, a[i]);
                    // 避免 LCM 溢出：若 current_lcm * (a[i]/g) 超过 r，则该子集倍数为 0
                    if (current_lcm > r / (a[i] / g)) {
                        overflow = true;
                        break;
                    }
                    current_lcm = current_lcm / g * a[i]; // 先除后乘避免溢出
                    if (current_lcm > r) {
                        overflow = true;
                        break;
                    }
                }
            }

            if (overflow) continue; // LCM 超过 r，无有效倍数

            // 计算 current_lcm 在 [l, r] 中的倍数数量
            ll cnt = (r / current_lcm) - ((l - 1) / current_lcm);
            // 容斥原理：奇加偶减
            if (subset_size % 2 == 1) {
                ans += cnt;
            } else {
                ans -= cnt;
            }
        }

        cout << ans << '\n';
    }
    return 0;
}
