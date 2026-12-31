#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
const int MAXN = 1005;
const int MAXM = 3005;
int n, m, c;
struct Edge {
    int u, v;
    ll len;
} e[MAXM];
ll cost[MAXN];
int par[MAXN], rk[MAXN];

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
    return a.len < b.len;
}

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
    for (int i = 1; i <= m; i++){
        ll len;
        cin >> e[i].u >> e[i].v >> len;
        e[i].len = len * c;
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
            sum += e[i].len;
            cnt++;
            if (cnt == n - 1){
                break;
            }
        }
    }
    ll ans = min_cost + sum;
    cout << ans << endl;
    return 0;
}
