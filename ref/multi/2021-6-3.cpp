#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[2005];
ll b[2005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q, i, l, r, len, mid;
    ll med, ans;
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
        mid = len / 2;
        nth_element(b, b + mid, b + len);
        med = b[mid];
        ans = 0;
        for (i = 0; i < len; i++){
            if (b[i] > med){
                ans += b[i] - med;
            }
            else{
                ans += med - b[i];
            }
        }
        cout << ans << endl;
    }
    return 0;
}
