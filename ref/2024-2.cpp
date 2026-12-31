#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[25];

ll gcd(ll x, ll y){
    while (y){
        x %= y;
        swap(x, y);
    }
    return x;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T, n, i, mask, num;
    ll l, r, ans, cur, cnt, g;
    bool flag;
    cin >> T;
    while (T--){
        cin >> n >> l >> r;
        for (i = 0; i < n; i++) cin >> a[i];
        ans = 0;
        for (mask = 1; mask < (1 << n); mask++){
            cur = 1;
            num = __builtin_popcount(mask);
            flag = false;
            for (i = 0; i < n; i++){
                if (mask & (1 << i)){
                    g = gcd(cur, a[i]);
                    if (cur > r / (a[i] / g)){
                        flag = true;
                        break;
                    }
                    cur = cur / g * a[i];
                    if (cur > r){
                        flag = true;
                        break;
                    }
                }
            }
            if (flag) continue;
            cnt = r / cur - (l - 1) / cur;
            if (num % 2 == 1) ans += cnt;
            else ans -= cnt;
        }
        cout << ans << endl;
    }
    return 0;
}
