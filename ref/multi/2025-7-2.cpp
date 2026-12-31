#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
const int MAXN = 1005;
const ll INF = (1LL << 62);
int n, m, c;
ll cost[MAXN];
ll g[MAXN][MAXN];
ll dis[MAXN];
int used[MAXN];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> m >> c;
    ll min_cost = 1e18;
    for (int i = 1; i <= n; i++){
        cin >> cost[i];
        if (cost[i] < min_cost){
            min_cost = cost[i];
        }
    }
    for (int i = 1; i <= n; i++){
        for (int j = 1; j <= n; j++){
            g[i][j] = INF;
        }
    }
    for (int i = 1; i <= m; i++){
        int u, v;
        ll len;
        cin >> u >> v >> len;
        ll w = len * c;
        if (w < g[u][v]){
            g[u][v] = w;
            g[v][u] = w;
        }
    }
    for (int i = 1; i <= n; i++){
        dis[i] = INF;
        used[i] = 0;
    }
    dis[1] = 0;
    ll sum = 0;
    for (int it = 1; it <= n; it++){
        int u = 0;
        for (int i = 1; i <= n; i++){
            if (!used[i] && (u == 0 || dis[i] < dis[u])){
                u = i;
            }
        }
        used[u] = 1;
        sum += dis[u];
        for (int v = 1; v <= n; v++){
            if (!used[v] && g[u][v] < dis[v]){
                dis[v] = g[u][v];
            }
        }
    }
    ll ans = min_cost + sum;
    cout << ans << endl;
    return 0;
}
