#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MOD = 1000000007;

ll pre[2005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, l, lo, hi, mid, pos, ans;
    ll s, a1, b, x, need;
    cin >> n >> s;
    cin >> a1 >> b;
    x = a1;
    pre[0] = 0;
    for (i = 0; i < n; i++){
        pre[i + 1] = pre[i] + x;
        x = (x * b) % MOD;
    }
    ans = n + 1;
    for (l = 0; l < n; l++){
        need = pre[l] + s;
        lo = l + 1;
        hi = n;
        pos = n + 1;
        while (lo <= hi){
            mid = (lo + hi) / 2;
            if (pre[mid] >= need){
                pos = mid;
                hi = mid - 1;
            }
            else{
                lo = mid + 1;
            }
        }
        if (pos <= n){
            ans = min(ans, pos - l);
        }
    }
    if (ans == n + 1){
        cout << -1 << endl;
    }
    else{
        cout << ans << endl;
    }
    return 0;
}
