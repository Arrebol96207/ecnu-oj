#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
const int MAXN = 1005;
const int MAXM = 3005;
const int MAXE = 6010;
const int LOG = 20;
int n, m;
struct Edge {
    int u, v;
    ll w;
} e[MAXM];
int fa[LOG][MAXN], dep[MAXN], head[MAXN], to[MAXE], nxt[MAXE];
int par[MAXN], rk[MAXN];
ll mx[LOG][MAXN], ew[MAXE];

int find(int x){
    if (par[x] != x){
        par[x] = find(par[x]);
    }
    return par[x];
}

bool unite(int x, int y){
    x = find(x);
    y = find(y);
    if (x == y){
        return false;
    }
    if (rk[x] < rk[y]){
        swap(x, y);
    }
    par[y] = x;
    rk[x] += rk[y];
    return true;
}

bool cmp(Edge a, Edge b){
    return a.w < b.w;
}

ll get_max(int u, int v){
    ll res = 0;
    if (dep[u] < dep[v]){
        swap(u, v);
    }
    for (int k = LOG - 1; k >= 0; k--){
        if (dep[fa[k][u]] >= dep[v]){
            if (mx[k][u] > res){
                res = mx[k][u];
            }
            u = fa[k][u];
        }
    }
    if (u == v){
        return res;
    }
    for (int k = LOG - 1; k >= 0; k--){
        if (fa[k][u] != fa[k][v]){
            if (mx[k][u] > res){
                res = mx[k][u];
            }
            if (mx[k][v] > res){
                res = mx[k][v];
            }
            u = fa[k][u];
            v = fa[k][v];
        }
    }
    if (mx[0][u] > res){
        res = mx[0][u];
    }
    if (mx[0][v] > res){
        res = mx[0][v];
    }
    return res;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> m;
    if (n == 1){
        cout << 0 << endl;
        return 0;
    }
    for (int i = 1; i <= m; i++){
        cin >> e[i].u >> e[i].v >> e[i].w;
    }
    sort(e + 1, e + m + 1, cmp);
    for (int i = 1; i <= n; i++){
        par[i] = i;
        rk[i] = 1;
    }
    ll sum = 0;
    int cnt = 0;
    for (int i = 1; i <= m; i++){
        if (unite(e[i].u, e[i].v)){
            sum += e[i].w;
            cnt++;
            to[cnt] = e[i].v;
            ew[cnt] = e[i].w;
            nxt[cnt] = head[e[i].u];
            head[e[i].u] = cnt;
            cnt++;
            to[cnt] = e[i].u;
            ew[cnt] = e[i].w;
            nxt[cnt] = head[e[i].v];
            head[e[i].v] = cnt;
        }
    }
    int q[MAXN];
    int qh = 1;
    int qt = 0;
    q[++qt] = 1;
    dep[1] = 1;
    while (qh <= qt){
        int u = q[qh++];
        for (int i = head[u]; i; i = nxt[i]){
            int v = to[i];
            if (v != fa[0][u]){
                dep[v] = dep[u] + 1;
                fa[0][v] = u;
                mx[0][v] = ew[i];
                q[++qt] = v;
            }
        }
    }
    for (int k = 1; k < LOG; k++){
        for (int i = 1; i <= n; i++){
            fa[k][i] = fa[k - 1][fa[k - 1][i]];
            mx[k][i] = max(mx[k - 1][i], mx[k - 1][fa[k - 1][i]]);
        }
    }
    ll best = 1e18;
    for (int i = 1; i <= m; i++){
        ll nw = (ll)e[i].u & e[i].v;
        ll me = get_max(e[i].u, e[i].v);
        ll cur = sum + nw - me;
        if (cur < best){
            best = cur;
        }
    }
    ll ans = sum;
    if (best < ans){
        ans = best;
    }
    cout << ans << endl;
    return 0;
}
