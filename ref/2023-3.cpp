#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

struct node{
    string s, ip, fp;
    int neg, len;
};

node a[5005];

bool cmp(node x, node y){
    if (x.neg != y.neg) return x.neg;
    if (x.neg == 0){
        if (x.len != y.len) return x.len < y.len;
        if (x.ip != y.ip) return x.ip < y.ip;
        return x.fp < y.fp;
    }
    if (y.len != x.len) return y.len < x.len;
    if (y.ip != x.ip) return y.ip < x.ip;
    return y.fp < x.fp;
}

node parse(string t){
    node r;
    int start = 0, i;
    if (t[0] == '-') start = 1;
    int point = -1;
    for (i = start; i < (int)t.size(); i++){
        if (t[i] == '.'){
            point = i;
            break;
        }
    }
    string ip, fp;
    if (point == -1){
        ip = t.substr(start);
    }
    else{
        ip = t.substr(start, point - start);
        fp = t.substr(point + 1);
    }
    int p = 0;
    while (p < (int)ip.size() && ip[p] == '0') p++;
    ip = ip.substr(p);
    while (!fp.empty() && fp[fp.size() - 1] == '0') fp.pop_back();
    r.s = t;
    r.neg = (start == 1 && (!ip.empty() || !fp.empty())) ? 1 : 0;
    r.len = ip.size();
    r.ip = ip;
    r.fp = fp;
    return r;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i;
    string t;
    cin >> n;
    for (i = 0; i < n; i++){
        cin >> t;
        a[i] = parse(t);
    }
    sort(a, a + n, cmp);
    for (i = 0; i < n; i++) cout << a[i].s << '\n';
    return 0;
}
