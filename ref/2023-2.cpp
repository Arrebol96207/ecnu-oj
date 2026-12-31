#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    ll x;
    int cnt = 0;
    cin >> x;
    while (x != 1){
        if (x % 2 == 1){
            x = 3 * x + 1;
        }
        else{
            x /= 2;
        }
        cnt++;
    }
    cout << cnt << endl;
    return 0;
}
