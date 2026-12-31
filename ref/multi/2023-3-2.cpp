#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

struct node{
    string s, key, ip, fp;
    int neg;
};

node a[5005];

bool cmp(node x, node y){
    if (x.neg != y.neg) return x.neg;
    if (x.neg == 0) return x.key < y.key;
    return x.key > y.key;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j, mxI = 0, mxF = 0;
    string t;
    cin >> n;
    for (i = 0; i < n; i++){
        cin >> t;
        a[i].s = t;
        int st = 0;
        if (t[0] == '-') st = 1;
        int dot = -1;
        for (j = st; j < (int)t.size(); j++){
            if (t[j] == '.'){
                dot = j;
                break;
            }
        }
        string x, y;
        if (dot == -1){
            x = t.substr(st);
        }
        else{
            x = t.substr(st, dot - st);
            y = t.substr(dot + 1);
        }
        int p = 0;
        while (p < (int)x.size() && x[p] == '0') p++;
        x = x.substr(p);
        while (!y.empty() && y[y.size() - 1] == '0') y.pop_back();
        a[i].neg = (st == 1 && (!x.empty() || !y.empty())) ? 1 : 0;
        a[i].ip = x;
        a[i].fp = y;
        if ((int)x.size() > mxI) mxI = (int)x.size();
        if ((int)y.size() > mxF) mxF = (int)y.size();
    }
    for (i = 0; i < n; i++){
        string x, y;
        for (j = 0; j < mxI - (int)a[i].ip.size(); j++) x += '0';
        x += a[i].ip;
        y = a[i].fp;
        for (j = 0; j < mxF - (int)a[i].fp.size(); j++) y += '0';
        a[i].key = x + y;
    }
    sort(a, a + n, cmp);
    for (i = 0; i < n; i++) cout << a[i].s << '\n';
    return 0;
}
