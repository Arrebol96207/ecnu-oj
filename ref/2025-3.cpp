#include <iostream>
#include <vector>
#include <algorithm>
#include <queue>
using namespace std;

typedef long long ll;
const int LOG = 20; // 足够覆盖n<=1e5的情况

// 边的结构体
struct Edge {
    int u, v;
    ll w;
    bool in_mst;
    Edge(int u_, int v_, ll w_) : u(u_), v(v_), w(w_), in_mst(false) {}
};

// 并查集（用于Kruskal）
struct DSU {
    vector<int> parent;
    vector<int> rank;
    DSU(int n) {
        parent.resize(n + 1);
        rank.resize(n + 1, 1);
        for (int i = 1; i <= n; ++i) parent[i] = i;
    }
    int find(int x) {
        if (parent[x] != x) parent[x] = find(parent[x]);
        return parent[x];
    }
    bool unite(int x, int y) {
        x = find(x);
        y = find(y);
        if (x == y) return false;
        if (rank[x] < rank[y]) swap(x, y);
        parent[y] = x;
        rank[x] += rank[y];
        return true;
    }
};

// 查询u和v在MST路径上的最大边权
ll get_max(int u, int v, const vector<int>& depth, const vector<vector<int>>& fa, const vector<vector<ll>>& max_edge) {
    ll res = 0;
    if (depth[u] < depth[v]) swap(u, v);
    // 将u提升到与v同深度
    for (int k = LOG - 1; k >= 0; --k) {
        if (depth[fa[k][u]] >= depth[v]) {
            res = max(res, max_edge[k][u]);
            u = fa[k][u];
        }
    }
    if (u == v) return res;
    // 一起向上跳，直到找到LCA
    for (int k = LOG - 1; k >= 0; --k) {
        if (fa[k][u] != fa[k][v]) {
            res = max(res, max_edge[k][u]);
            res = max(res, max_edge[k][v]);
            u = fa[k][u];
            v = fa[k][v];
        }
    }
    // 加上最后到LCA的边权
    res = max(res, max_edge[0][u]);
    res = max(res, max_edge[0][v]);
    return res;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m;
    cin >> n >> m;
    if (n == 1) { // 特判：单个节点无需边
        cout << 0 << endl;
        return 0;
    }

    // 读入所有边
    vector<Edge> edges;
    for (int i = 0; i < m; ++i) {
        int u, v;
        ll w;
        cin >> u >> v >> w;
        edges.emplace_back(u, v, w);
    }

    // Step 1: Kruskal求常规MST
    sort(edges.begin(), edges.end(), [](const Edge& a, const Edge& b) {
        return a.w < b.w;
    });
    DSU dsu(n);
    ll sum = 0;
    vector<vector<pair<int, ll>>> adj(n + 1); // MST的邻接表
    for (auto& e : edges) {
        if (dsu.unite(e.u, e.v)) {
            e.in_mst = true;
            sum += e.w;
            adj[e.u].emplace_back(e.v, e.w);
            adj[e.v].emplace_back(e.u, e.w);
        }
    }

    // Step 2: 倍增法预处理LCA和路径最大边权
    vector<int> depth(n + 1, 0);
    vector<vector<int>> fa(LOG, vector<int>(n + 1, 0));
    vector<vector<ll>> max_edge(LOG, vector<ll>(n + 1, 0));
    queue<int> q;
    q.push(1);
    depth[1] = 1;
    fa[0][1] = 0;
    max_edge[0][1] = 0;
    while (!q.empty()) { // BFS初始化父节点和深度
        int u = q.front();
        q.pop();
        for (auto [v, w] : adj[u]) {
            if (v != fa[0][u]) {
                depth[v] = depth[u] + 1;
                fa[0][v] = u;
                max_edge[0][v] = w;
                q.push(v);
            }
        }
    }
    // 预处理倍增数组
    for (int k = 1; k < LOG; ++k) {
        for (int i = 1; i <= n; ++i) {
            fa[k][i] = fa[k - 1][fa[k - 1][i]];
            max_edge[k][i] = max(max_edge[k - 1][i], max_edge[k - 1][fa[k - 1][i]]);
        }
    }

    // Step 3: 计算所有超能力候选值
    ll min_candidate = 1e18;
    for (auto& e : edges) {
        ll new_w = (ll)e.u & e.v;
        if (e.in_mst) { // 修改树边
            ll current = sum - e.w + new_w;
            min_candidate = min(min_candidate, current);
        } else { // 修改非树边
            ll max_e = get_max(e.u, e.v, depth, fa, max_edge);
            ll current = sum + new_w - max_e;
            min_candidate = min(min_candidate, current);
        }
    }

    // Step 4: 取最小值
    ll ans = min(sum, min_candidate);
    cout << ans << endl;

    return 0;
}
