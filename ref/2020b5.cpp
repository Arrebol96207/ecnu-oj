#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int b[35];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, i, j, n = 0, ans = 0;
    cin >> x >> i >> j;
    while (x > 0){
        b[n++] = x % 2;
        x /= 2;
    }
    swap(b[i], b[j]);
    for (i = 31; i >= 0; i--){
        ans = ans * 2 + b[i];
    }
    cout << ans << endl;
    return 0;
}
