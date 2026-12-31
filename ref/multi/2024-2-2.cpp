#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[25], b[25], l, r, ans;
int m = 0;

ll gcd(ll x, ll y){
    while (y){
        x %= y;
        swap(x, y);
    }
    return x;
}

void dfs(int idx, ll cur, int cnt){
    if (idx == m){
        if (cnt > 0){
            ll num = r / cur - (l - 1) / cur;
            if (cnt & 1) ans += num;
            else ans -= num;
        }
        return;
    }
    dfs(idx + 1, cur, cnt);
    ll g = gcd(cur, b[idx]);
    if (cur <= r / (b[idx] / g)){
        dfs(idx + 1, cur / g * b[idx], cnt + 1);
    }
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T, n, i, j;
    bool bad;
    cin >> T;
    while (T--){
        cin >> n >> l >> r;
        for (i = 0; i < n; i++) cin >> a[i];
        sort(a, a + n);
        m = 0;
        for (i = 0; i < n; i++){
            bad = false;
            for (j = 0; j < m; j++){
                if (a[i] % b[j] == 0){
                    bad = true;
                    break;
                }
            }
            if (!bad) b[m++] = a[i];
        }
        ans = 0;
        dfs(0, 1, 0);
        cout << ans << endl;
    }
    return 0;
}
