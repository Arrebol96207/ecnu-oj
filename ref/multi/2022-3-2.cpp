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
    string s;
    getline(cin, s);
    int pos = 0, len = s.size(), cnt = 0, i;
    while (pos < len){
        while (pos < len && s[pos] == ' ') pos++;
        if (pos >= len) break;
        bool neg = false;
        if (s[pos] == '-'){
            neg = true;
            pos++;
        }
        long long b = 0;
        while (pos < len && s[pos] >= '0' && s[pos] <= '9'){
            b = b * 10 + (s[pos] - '0');
            pos++;
        }
        int val = neg ? (int)-b : (int)b;
        int sz = 0, u = val;
        if (u < 0) u = -u;
        while (u){
            u /= 10;
            sz++;
        }
        a[cnt].num = val;
        a[cnt].sz = sz;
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
