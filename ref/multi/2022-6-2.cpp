#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int b[31];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, i, j, k, ans = 0;
    cin >> x >> i >> j;
    for (k = 0; k < 31; k++){
        b[k] = (x >> k) & 1;
    }
    swap(b[i], b[j]);
    for (k = 30; k >= 0; k--){
        ans = ans * 2 + b[k];
    }
    cout << ans << endl;
    return 0;
}
