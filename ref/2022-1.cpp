// 差分计数（参考实现，源自 2020-01「差分计数」unordered_map 版，可处理任意 int 值域）
#include <iostream>
#include <unordered_map>
#include <algorithm>
using namespace std;
typedef long long ll;

int a[200005];

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    ll x;
    cin >> n >> x;
    for (int i = 0; i < n; i++) cin >> a[i];

    unordered_map<int, int> cnt;
    cnt.reserve(n * 2);
    for (int i = 0; i < n; i++) cnt[a[i]]++;

    ll result = 0;
    for (int i = 0; i < n; i++) {
        ll t = (ll)a[i] + x;
        if (t >= -1000000000LL && t <= 1000000000LL) result += cnt[(int)t];
    }

    cout << result << "\n";
    return 0;
}
