#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int step(ll x){
    if (x == 1) return 0;
    if (x % 2 == 1) return 1 + step(3 * x + 1);
    return 1 + step(x / 2);
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    ll x;
    cin >> x;
    cout << step(x) << endl;
    return 0;
}
