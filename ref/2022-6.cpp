#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, i, j;
    cin >> x >> i >> j;
    int biti = (x >> i) & 1;
    int bitj = (x >> j) & 1;
    if (biti == bitj){
        cout << x;
    }
    else{
        x = x ^ (1 << i);
        x = x ^ (1 << j);
        cout << x;
    }
    return 0;
}
