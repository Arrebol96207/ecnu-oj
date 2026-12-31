#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n, k, a[20005];

bool check(ll t){
    ll sum = 0;
    for (int i = 1; i <= n; i++){
        sum += t / a[i];
        if (sum >= k) return true;
    }
    return false;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int i, amin = 2000000000;
    cin >> n >> k;
    for (i = 1; i <= n; i++){
        cin >> a[i];
        if (a[i] < amin) amin = a[i];
    }
    ll lo = 0, hi = (ll)amin * k, mid;
    while (lo < hi){
        mid = lo + (hi - lo) / 2;
        if (check(mid)) hi = mid;
        else lo = mid + 1;
    }
    cout << lo << endl;
    return 0;
}
