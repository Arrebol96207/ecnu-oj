#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n;
ll x;
ll a[1000005];

int lower(ll v){
    int l = 0, r = n;
    while(l < r){
        int mid = (l + r) / 2;
        if(a[mid] >= v){
            r = mid;
        } else {
            l = mid + 1;
        }
    }
    return l;
}

int upper(ll v){
    int l = 0, r = n;
    while(l < r){
        int mid = (l + r) / 2;
        if(a[mid] > v){
            r = mid;
        } else {
            l = mid + 1;
        }
    }
    return l;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> x;
    for(int i = 0; i < n; i++){
        cin >> a[i];
    }
    sort(a, a + n);
    ll ans = 0;
    for(int i = 0; i < n; i++){
        ll t = a[i] + x;
        ans += upper(t) - lower(t);
    }
    cout << ans << endl;
    return 0;
}
