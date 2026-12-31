#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[2005];
ll b[2005];
ll s[2005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q, i, l, r, len, mid;
    ll med, ls, rs, ans;
    cin >> n;
    for (i = 0; i < n; i++){
        cin >> a[i];
    }
    cin >> q;
    while (q--){
        cin >> l >> r;
        l--;
        r--;
        len = r - l + 1;
        for (i = 0; i < len; i++){
            b[i] = a[l + i];
        }
        sort(b, b + len);
        s[0] = 0;
        for (i = 0; i < len; i++){
            s[i + 1] = s[i] + b[i];
        }
        mid = len / 2;
        med = b[mid];
        ls = s[mid];
        rs = s[len] - s[mid + 1];
        ans = (med * mid - ls) + (rs - med * (len - 1 - mid));
        cout << ans << endl;
    }
    return 0;
}
