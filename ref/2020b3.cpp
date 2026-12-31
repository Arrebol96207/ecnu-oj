#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    ll x = n;
    int cnt = 0;
    while(true){
        ll t = x;
        ll r = 0;
        while(t > 0){
            r = r * 10 + t % 10;
            t /= 10;
        }
        if(r == x){
            break;
        }
        x = x + r;
        cnt++;
    }
    cout << cnt << " " << x << endl;
    return 0;
}
