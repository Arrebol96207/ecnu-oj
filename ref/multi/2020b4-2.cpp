#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

struct Node{
    ll r, h;
};

Node c[1005];
ll side[1005];

bool cmp(Node a, Node b){
    return a.r > b.r;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, k, i, j, p, m;
    cin >> n >> k;
    for(i = 0; i < n; i++){
        cin >> c[i].r >> c[i].h;
    }
    sort(c, c + n, cmp);
    ll ans = 0;
    for(p = 0; p < n; p++){
        if(n - p < k){
            break;
        }
        m = 0;
        for(i = p + 1; i < n; i++){
            side[m++] = 2 * c[i].r * c[i].h;
        }
        sort(side, side + m);
        ll cur = 2 * c[p].r * c[p].h + c[p].r * c[p].r;
        for(j = 0; j < k - 1; j++){
            cur += side[m - 1 - j];
        }
        if(cur > ans){
            ans = cur;
        }
    }
    cout << ans << endl;
    return 0;
}
