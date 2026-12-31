#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int LOG = 13;
int p[5005], g[5005], st[5005], dep[5005], up[LOG][5005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q, i, j, top = 0, x, y, d;
    cin >> n;
    for (i = 1; i <= n; i++) cin >> p[i];
    for (i = 1; i <= n; i++){
        while (top > 0 && p[st[top]] <= p[i]) top--;
        if (top > 0) g[i] = st[top];
        else g[i] = 0;
        st[++top] = i;
    }
    for (i = 1; i <= n; i++){
        dep[i] = dep[g[i]] + 1;
        up[0][i] = g[i];
    }
    for (j = 1; j < LOG; j++){
        for (i = 1; i <= n; i++){
            up[j][i] = up[j - 1][up[j - 1][i]];
        }
    }
    cin >> q;
    while (q--){
        cin >> x >> y;
        if (x < y){
            cout << "Yes\n";
            continue;
        }
        if (dep[y] > dep[x]){
            cout << "No\n";
            continue;
        }
        d = dep[x] - dep[y];
        for (j = 0; j < LOG; j++){
            if (d & (1 << j)) x = up[j][x];
        }
        if (x == y) cout << "Yes\n";
        else cout << "No\n";
    }
    return 0;
}
