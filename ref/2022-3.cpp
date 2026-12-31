#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

struct node{
    int num, sz;
};

node a[5005];

bool cmp(node x, node y){
    if (x.sz != y.sz) return x.sz > y.sz;
    return x.num < y.num;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int x, cnt = 0, i, u, d;
    while (cin >> x){
        u = x < 0 ? -x : x;
        d = 0;
        while (u > 0){
            u /= 10;
            d++;
        }
        a[cnt].num = x;
        a[cnt].sz = d;
        cnt++;
    }
    sort(a, a + cnt, cmp);
    for (i = 0; i < cnt; i++){
        if (i > 0) cout << ' ';
        cout << a[i].num;
    }
    cout << endl;
    return 0;
}
