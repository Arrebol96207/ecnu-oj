#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
int n, k, a[20005];

bool check(ll t){
    ll sum = 0;
    for (int i = 1; i <= n; i++){
        sum += t / a[i];
        if (sum >= k){
            return true;
        }
    }
    return sum >= k;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> k;
    for (int i = 1; i <= n; i++){
        cin >> a[i];
    }
    ll l = 0;
    ll r = 1e18;
    ll ans = r;
    while (l <= r){
        ll mid = l + (r - l) / 2;
        if (check(mid)){
            ans = mid;
            r = mid - 1;
        }
        else{
            l = mid + 1;
        }
    }
    cout << ans << endl;
    return 0;
}
