#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n;
ll x, a[200005];

int lower(ll v){
    int l = 0, r = n;
    while (l < r){
        int mid = (l + r) / 2;
        if (a[mid] >= v){
            r = mid;
        }
        else{
            l = mid + 1;
        }
    }
    return l;
}

int upper(ll v){
    int l = 0, r = n;
    while (l < r){
        int mid = (l + r) / 2;
        if (a[mid] > v){
            r = mid;
        }
        else{
            l = mid + 1;
        }
    }
    return l;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int i;
    ll ans = 0;
    cin >> n >> x;
    for (i = 0; i < n; i++){
        cin >> a[i];
    }
    sort(a, a + n);
    for (i = 0; i < n; i++){
        ans += upper(a[i] + x) - lower(a[i] + x);
    }
    cout << ans << endl;
    return 0;
}
