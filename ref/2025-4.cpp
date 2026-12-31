#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    ll pre;
    cin >> pre;
    int ans = 1;
    int cnt = 1;
    for (int i = 2; i <= n; i++){
        ll x;
        cin >> x;
        if (x == pre + 1){
            cnt++;
            if (cnt > ans){
                ans = cnt;
            }
        }
        else{
            cnt = 1;
        }
        pre = x;
    }
    cout << ans << endl;
    return 0;
}
