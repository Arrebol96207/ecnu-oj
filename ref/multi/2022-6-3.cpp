#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, i, j, bi, bj;
    cin >> x >> i >> j;
    bi = (x >> i) & 1;
    bj = (x >> j) & 1;
    x = x - (bi << i) - (bj << j) + (bi << j) + (bj << i);
    cout << x << endl;
    return 0;
}
