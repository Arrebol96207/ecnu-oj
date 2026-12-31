#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MOD = 1000000007;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    ll n, s, a, b, sum = 0, x, ans;
    int l = 0, r;
    cin >> n >> s;
    cin >> a >> b;
    x = a;
    ans = n + 1;
    for (r = 0; r < n; r++){
        sum += x;
        x = (x * b) % MOD;
        while (sum >= s){
            ans = min(ans, (ll)r - l + 1);
            sum -= a;
            a = (a * b) % MOD;
            l++;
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
