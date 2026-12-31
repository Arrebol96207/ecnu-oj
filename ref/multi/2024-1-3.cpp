#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int p[5005], g[5005], st[5005];
int head[5005], nxt[5005], to[5005], ecnt = 0;
int tin[5005], tout[5005], it[5005];

void add(int u, int v){
    to[++ecnt] = v;
    nxt[ecnt] = head[u];
    head[u] = ecnt;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q, i, top = 0, x, y, u, e, timer = 0;
    cin >> n;
    for (i = 1; i <= n; i++) cin >> p[i];
    for (i = 1; i <= n; i++){
        while (top > 0 && p[st[top]] <= p[i]) top--;
        if (top > 0) g[i] = st[top];
        else g[i] = 0;
        st[++top] = i;
    }
    for (i = 1; i <= n; i++) add(g[i], i);
    top = 0;
    st[++top] = 0;
    for (i = 0; i <= n; i++) it[i] = head[i];
    while (top > 0){
        u = st[top];
        if (tin[u] == 0) tin[u] = ++timer;
        if (it[u] != 0){
            e = it[u];
            it[u] = nxt[e];
            st[++top] = to[e];
        }
        else{
            tout[u] = timer;
            top--;
        }
    }
    cin >> q;
    while (q--){
        cin >> x >> y;
        if (x < y){
            cout << "Yes\n";
            continue;
        }
        if (tin[y] <= tin[x] && tout[x] <= tout[y]) cout << "Yes\n";
        else cout << "No\n";
    }
    return 0;
}
