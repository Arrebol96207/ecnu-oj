#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

typedef long long ll;

// 并查集（用于Kruskal算法）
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

// 道路结构体
struct Edge {
    int u, v;
    ll len;
    Edge(int u_, int v_, ll len_) : u(u_), v(v_), len(len_) {}
};

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n, m, c;
    cin >> n >> m >> c;
    vector<ll> cost(n + 1); // 每个村子建电站的成本
    ll min_cost = 1e18;
    for (int i = 1; i <= n; ++i) {
        cin >> cost[i];
        min_cost = min(min_cost, cost[i]); // 找到最小的建电站成本
    }

    vector<Edge> edges;
    for (int i = 0; i < m; ++i) {
        int u, v;
        ll len;
        cin >> u >> v >> len;
        edges.emplace_back(u, v, len * c); // 道路成本 = 长度 * 单位成本c
    }

    // Kruskal算法求MST的修路成本
    sort(edges.begin(), edges.end(), [](const Edge& a, const Edge& b) {
        return a.len < b.len;
    });
    DSU dsu(n);
    ll mst_cost = 0;
    int edges_used = 0;
    for (const auto& e : edges) {
        if (dsu.unite(e.u, e.v)) {
            mst_cost += e.len;
            edges_used++;
            if (edges_used == n - 1) break; // MST已形成
        }
    }

    // 总最小成本 = 最小建电站成本 + MST修路成本
    ll total = min_cost + mst_cost;
    cout << total << endl;

    return 0;
}
