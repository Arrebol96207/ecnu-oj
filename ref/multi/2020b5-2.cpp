#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, i, j;
    cin >> x >> i >> j;
    int bi = (x >> i) & 1;
    int bj = (x >> j) & 1;
    if(bi != bj){
        x ^= (1 << i);
        x ^= (1 << j);
    }
    cout << x << endl;
    return 0;
}
