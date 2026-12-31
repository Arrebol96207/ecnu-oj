#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n, m;
ll k, a[1005], b[1005];

ll count_ge(ll mid){
    ll cnt = 0;
    int i, l, r, mm, pos;
    for (i = 0; i < n; i++){
        if (a[i] > 0){
            l = 0;
            r = m - 1;
            pos = m;
            while (l <= r){
                mm = (l + r) / 2;
                if (a[i] * b[mm] >= mid){
                    pos = mm;
                    r = mm - 1;
                }
                else{
                    l = mm + 1;
                }
            }
            cnt += m - pos;
        }
        else if (a[i] < 0){
            l = 0;
            r = m - 1;
            pos = -1;
            while (l <= r){
                mm = (l + r) / 2;
                if (a[i] * b[mm] >= mid){
                    pos = mm;
                    l = mm + 1;
                }
                else{
                    r = mm - 1;
                }
            }
            cnt += pos + 1;
        }
        else{
            if (mid <= 0) cnt += m;
        }
    }
    return cnt;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int i, j;
    ll left, right, mid, ans, prod, mn = (ll)4e18, mx = -(ll)4e18;
    cin >> n >> m >> k;
    for (i = 0; i < n; i++) cin >> a[i];
    for (i = 0; i < m; i++) cin >> b[i];
    sort(b, b + m);
    for (i = 0; i < n; i++){
        for (j = 0; j < m; j++){
            prod = a[i] * b[j];
            mn = min(mn, prod);
            mx = max(mx, prod);
        }
    }
    left = mn;
    right = mx;
    ans = mn;
    while (left <= right){
        mid = left + (right - left) / 2;
        if (count_ge(mid) >= k){
            ans = mid;
            left = mid + 1;
        }
        else{
            right = mid - 1;
        }
    }
    cout << ans << endl;
    return 0;
}
