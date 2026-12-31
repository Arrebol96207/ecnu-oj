#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
const int MAXN = 1005;
const int MAXM = 3005;
const int MAXE = 6010;
int n, m;
struct Edge {
    int u, v;
    ll w;
} e[MAXM];
int head[MAXN], to[MAXE], nxt[MAXE];
int par[MAXN], rk[MAXN];
ll ew[MAXE];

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

ll dfs(int u, int p, int target, ll mx){
    if (u == target){
        return mx;
    }
    for (int i = head[u]; i; i = nxt[i]){
        int v = to[i];
        if (v == p){
            continue;
        }
        ll res = dfs(v, u, target, max(mx, ew[i]));
        if (res >= 0){
            return res;
        }
    }
    return -1;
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
    ll best = 1e18;
    for (int i = 1; i <= m; i++){
        ll nw = (ll)e[i].u & e[i].v;
        ll me = dfs(e[i].u, 0, e[i].v, 0);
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
