#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n;
ll x;
ll a[1000005];
int c[1000005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> x;
    for(int i = 0; i < n; i++){
        cin >> a[i];
    }
    sort(a, a + n);
    int m = 0;
    for(int i = 0; i < n; i++){
        if(m == 0 || a[i] != a[m - 1]){
            a[m] = a[i];
            c[m] = 1;
            m++;
        } else {
            c[m - 1]++;
        }
    }
    ll ans = 0;
    int j = 0;
    for(int i = 0; i < m; i++){
        ll t = a[i] + x;
        while(j < m && a[j] < t){
            j++;
        }
        if(j < m && a[j] == t){
            ans += (ll)c[i] * c[j];
        }
    }
    cout << ans << endl;
    return 0;
}
