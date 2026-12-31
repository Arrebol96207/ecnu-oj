#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MOD = 1000000007;

ll a[2005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j, ans;
    ll s, b, x, sum;
    cin >> n >> s;
    cin >> a[0] >> b;
    x = a[0];
    for (i = 0; i < n; i++){
        a[i] = x;
        x = (x * b) % MOD;
    }
    ans = n + 1;
    for (i = 0; i < n; i++){
        sum = 0;
        for (j = i; j < n; j++){
            sum += a[j];
            if (sum >= s){
                ans = min(ans, j - i + 1);
                break;
            }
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
