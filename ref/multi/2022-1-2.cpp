#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[200005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j, p, q;
    ll x, ans = 0, v, c, d;
    cin >> n >> x;
    for (i = 0; i < n; i++){
        cin >> a[i];
    }
    sort(a, a + n);
    i = 0;
    p = 0;
    while (i < n){
        j = i;
        while (j < n && a[j] == a[i]){
            j++;
        }
        v = a[i] + x;
        while (p < n && a[p] < v){
            p++;
        }
        q = p;
        while (q < n && a[q] == v){
            q++;
        }
        c = j - i;
        d = q - p;
        ans += c * d;
        i = j;
        p = q;
    }
    cout << ans << endl;
    return 0;
}
