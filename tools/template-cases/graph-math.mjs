// 模板速查 · 图论与数学（graph-math）完整可编译用例
// 每个用例的 name 与 template-expansion/graph-math.json 中的模板一一对应；
// code 是可直接用 g++ -std=c++17 编译运行的完整程序，会真实调用对应模板的实现；
// expect 为独立计算（JS 重算/暴力/代入验证）的期望输出，逐行精确匹配。
export default [
  {
    name: "DFS 连通块",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
vector<int> g[N];
bool vis[N];

int dfs(int u){
    vis[u] = true;
    int cnt = 1;                        // 连通块内的结点数
    for(int v : g[u]){
        if(!vis[v]) cnt += dfs(v);
    }
    return cnt;
}

int main(){
    int n = 6;
    vector<pair<int,int>> edges = {{1,2},{2,3},{4,5}};
    for(auto [u, v] : edges){
        g[u].push_back(v);
        g[v].push_back(u);
    }
    bool first = true;
    for(int i = 1; i <= n; i++){
        if(vis[i]) continue;
        int c = dfs(i);
        if(!first) cout << ' ';
        cout << c;
        first = false;
    }
    cout << '\n';

    // 有向图：同一个函数，只沿有向边走
    for(int i = 1; i <= n; i++) g[i].clear();
    fill(vis, vis + n + 1, false);
    g[2].push_back(1);
    g[2].push_back(3);
    g[3].push_back(4);
    g[5].push_back(4);
    int starts[] = {2, 5, 4};
    for(int i = 0; i < 3; i++){
        fill(vis, vis + n + 1, false);
        int c = dfs(starts[i]);
        cout << c;
        if(i == 2) cout << '\n';
        else cout << ' ';
    }
    return 0;
}
`,
    expect: [
      "3 2 1",
      "4 2 1"
    ],
  },
  {
    name: "拓扑排序",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
vector<int> g[N];
int indeg[N];                           // 读入边 (u, v) 时 ++indeg[v]
vector<int> order;

bool topo_sort(int n){                  // 有环返回 false；否则 order 为一种拓扑序
    queue<int> q;
    order.clear();
    for(int i = 1; i <= n; i++)
        if(indeg[i] == 0) q.push(i);
    while(!q.empty()){
        int u = q.front();
        q.pop();
        order.push_back(u);
        for(int v : g[u]){
            if(--indeg[v] == 0) q.push(v);
        }
    }
    return (int)order.size() == n;      // 注意：indeg 已被修改，同一张图只调用一次
}

int main(){
    auto reset = [&](int n){
        for(int i = 1; i <= n; i++){
            g[i].clear();
            indeg[i] = 0;
        }
    };
    auto add_edge = [&](int u, int v){
        g[u].push_back(v);
        ++indeg[v];
    };
    auto print_result = [&](bool ok){
        cout << (ok ? "true" : "false") << ' ' << order.size();
        for(int x : order) cout << ' ' << x;
        cout << '\n';
    };

    // 有向无环图：1->2, 1->3, 2->4, 3->4, 4->5
    reset(5);
    add_edge(1, 2);
    add_edge(1, 3);
    add_edge(2, 4);
    add_edge(3, 4);
    add_edge(4, 5);
    print_result(topo_sort(5));

    // 有环：1->2->3->1
    reset(3);
    add_edge(1, 2);
    add_edge(2, 3);
    add_edge(3, 1);
    print_result(topo_sort(3));

    // 入度为 0 的点不止一个：2->1, 2->3, 4->3
    reset(4);
    add_edge(2, 1);
    add_edge(2, 3);
    add_edge(4, 3);
    print_result(topo_sort(4));

    // 单个孤立点
    reset(1);
    print_result(topo_sort(1));
    return 0;
}
`,
    expect: [
      "true 5 1 2 3 4 5",
      "false 0",
      "true 4 2 4 1 3",
      "true 1 1"
    ],
  },
  {
    name: "Dijkstra 堆优化",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
const long long INF = (1LL << 62);
vector<pair<int,int>> g[N];             // 有向边 g[u] = {v, w}，无向图要加两条

vector<long long> dijkstra(int s, int n){
    vector<long long> dist(n + 1, INF);
    using P = pair<long long,int>;
    priority_queue<P, vector<P>, greater<P>> pq;
    dist[s] = 0;
    pq.push({0, s});
    while(!pq.empty()){
        auto [d, u] = pq.top();
        pq.pop();
        if(d != dist[u]) continue;      // 过期的旧距离
        for(auto [v, w] : g[u]){
            if(dist[v] > d + w){
                dist[v] = d + w;
                pq.push({dist[v], v});
            }
        }
    }
    return dist;
}

int main(){
    auto print_dist = [&](const vector<long long>& dist, int n){
        for(int i = 1; i <= n; i++){
            if(i > 1) cout << ' ';
            if(dist[i] == INF) cout << "INF";
            else cout << dist[i];
        }
        cout << '\n';
    };

    // 有向图，含重边、0 权边、不可达点
    for(int i = 1; i <= 5; i++) g[i].clear();
    g[1].push_back({2, 7});
    g[1].push_back({2, 1});
    g[1].push_back({3, 4});
    g[2].push_back({3, 0});
    g[3].push_back({4, 2});
    g[2].push_back({4, 10});
    print_dist(dijkstra(1, 5), 5);
    print_dist(dijkstra(4, 5), 5);

    // 单点图
    for(int i = 1; i <= 4; i++) g[i].clear();
    print_dist(dijkstra(1, 1), 1);

    // 无向图：两个方向都要加边
    for(int i = 1; i <= 4; i++) g[i].clear();
    auto add = [&](int u, int v, int w){
        g[u].push_back({v, w});
        g[v].push_back({u, w});
    };
    add(1, 2, 2);
    add(2, 3, 3);
    add(1, 3, 10);
    add(3, 4, 1);
    print_dist(dijkstra(4, 4), 4);
    print_dist(dijkstra(2, 4), 4);
    return 0;
}
`,
    expect: [
      "0 1 1 3 INF",
      "INF INF INF 0 INF",
      "0",
      "6 4 1 0",
      "2 0 3 4"
    ],
  },
  {
    name: "SPFA 最短路与负环",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
const long long INF = (1LL << 62);
vector<pair<int,int>> g[N];             // g[u] = {v, w}
long long dist[N];
int cnt[N];                             // cnt[v]：到 v 的当前最短路经过的边数
bool inq[N];

bool spfa(int s, int n){                // 存在从 s 可达的负环时返回 false
    fill(dist, dist + n + 1, INF);
    fill(inq, inq + n + 1, false);
    fill(cnt, cnt + n + 1, 0);
    queue<int> q;
    dist[s] = 0;
    q.push(s);
    inq[s] = true;
    while(!q.empty()){
        int u = q.front();
        q.pop();
        inq[u] = false;
        for(auto [v, w] : g[u]){
            if(dist[v] > dist[u] + w){
                dist[v] = dist[u] + w;
                cnt[v] = cnt[u] + 1;          // 最短路经过的边数
                if(cnt[v] >= n) return false; // 经过 >= n 条边，说明有负环
                if(!inq[v]){
                    q.push(v);
                    inq[v] = true;
                }
            }
        }
    }
    return true;
}

int main(){
    auto report = [&](bool ok, int n){
        cout << (ok ? "true" : "false");
        if(ok){
            for(int i = 1; i <= n; i++){
                cout << ' ';
                if(dist[i] == INF) cout << "INF";
                else cout << dist[i];
            }
        }
        cout << '\n';
    };

    // 有负权边但没有负环
    for(int i = 1; i <= 5; i++) g[i].clear();
    g[1].push_back({2, 4});
    g[1].push_back({3, 5});
    g[2].push_back({3, -2});
    g[3].push_back({4, 3});
    g[2].push_back({4, 10});
    report(spfa(1, 4), 4);

    // 从 1 可达的负环：1->2->3->1 权值和为 -3
    for(int i = 1; i <= 5; i++) g[i].clear();
    g[1].push_back({2, 1});
    g[2].push_back({3, -5});
    g[3].push_back({1, 1});
    report(spfa(1, 3), 3);

    // 负环存在但从源点 1 不可达：只判「从 s 可达」的负环
    for(int i = 1; i <= 5; i++) g[i].clear();
    g[1].push_back({2, 7});
    g[3].push_back({4, -5});
    g[4].push_back({3, 1});
    report(spfa(1, 4), 4);

    // 单点无边
    g[1].clear();
    report(spfa(1, 1), 1);

    // 单点负自环
    g[1].push_back({1, -1});
    report(spfa(1, 1), 1);
    return 0;
}
`,
    expect: [
      "true 0 4 2 5",
      "false",
      "true 0 7 INF INF",
      "true 0",
      "false"
    ],
  },
  {
    name: "Floyd 全源最短路",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 310;
const long long INF = (1LL << 62);
long long d[N][N];                      // 初始 d[i][i] = 0，其余为 INF；读入边取 min

void floyd(int n){
    for(int k = 1; k <= n; k++)
        for(int i = 1; i <= n; i++){
            if(d[i][k] == INF) continue;
            for(int j = 1; j <= n; j++){
                if(d[k][j] == INF) continue;
                if(d[i][j] > d[i][k] + d[k][j])
                    d[i][j] = d[i][k] + d[k][j];
            }
        }
    // 负环判定：若存在 i 使得 d[i][i] < 0，则图中有负环
}

int main(){
    auto init = [&](int n){
        for(int i = 1; i <= n; i++)
            for(int j = 1; j <= n; j++)
                d[i][j] = (i == j ? 0 : INF);
    };
    auto set_edge = [&](int u, int v, long long w){
        d[u][v] = min(d[u][v], w);
    };

    // 有向图，含负权边、重边、零权环
    init(4);
    set_edge(1, 2, 5);
    set_edge(1, 2, 4);
    set_edge(2, 3, -2);
    set_edge(3, 4, 1);
    set_edge(1, 4, 10);
    set_edge(4, 2, 1);
    floyd(4);
    for(int i = 1; i <= 4; i++){
        for(int j = 1; j <= 4; j++){
            if(j > 1) cout << ' ';
            if(d[i][j] == INF) cout << "INF";
            else cout << d[i][j];
        }
        cout << '\n';
    }

    // 负环：1->2->3->1 权值和为 -1
    init(3);
    set_edge(1, 2, 1);
    set_edge(2, 3, -2);
    set_edge(3, 1, 0);
    floyd(3);
    bool neg = false;
    for(int i = 1; i <= 3; i++)
        if(d[i][i] < 0) neg = true;
    cout << (neg ? "NEG" : "OK") << '\n';

    // 单点图
    init(1);
    floyd(1);
    cout << d[1][1] << '\n';
    return 0;
}
`,
    expect: [
      "0 4 2 3",
      "INF 0 -2 -1",
      "INF 2 0 1",
      "INF 1 -1 0",
      "NEG",
      "0"
    ],
  },
  {
    name: "Prim 最小生成树",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 510;
const long long INF = (1LL << 62);
long long w[N][N];                      // 无向图邻接矩阵，初始化为 INF

long long prim(int n){                  // 图不连通返回 -1
    vector<long long> dist(n + 1, INF);
    vector<bool> used(n + 1, false);
    long long mst = 0;
    dist[1] = 0;
    for(int i = 1; i <= n; i++){
        int u = 0;
        for(int v = 1; v <= n; v++)
            if(!used[v] && (u == 0 || dist[v] < dist[u])) u = v;
        if(dist[u] == INF) return -1;   // 剩下的点都连不过来
        used[u] = true;
        mst += dist[u];
        for(int v = 1; v <= n; v++)
            if(!used[v] && w[u][v] < dist[v]) dist[v] = w[u][v];
    }
    return mst;
}

int main(){
    auto reset = [&](int n){
        for(int i = 1; i <= n; i++)
            for(int j = 1; j <= n; j++)
                w[i][j] = (i == j ? 0 : INF);
    };
    auto add = [&](int u, int v, long long c){
        w[u][v] = min(w[u][v], c);
        w[v][u] = min(w[v][u], c);
    };

    // 无向图，含重边：1-2(1/5), 2-3(2), 1-3(3), 3-4(4), 2-4(6)
    reset(4);
    add(1, 2, 1);
    add(1, 2, 5);
    add(2, 3, 2);
    add(1, 3, 3);
    add(3, 4, 4);
    add(2, 4, 6);
    cout << prim(4) << '\n';

    // 不连通
    reset(3);
    add(1, 2, 5);
    cout << prim(3) << '\n';

    // 单点
    reset(1);
    cout << prim(1) << '\n';

    // 负权边
    reset(3);
    add(1, 2, -5);
    add(2, 3, -2);
    add(1, 3, 10);
    cout << prim(3) << '\n';
    return 0;
}
`,
    expect: [
      "7",
      "-1",
      "0",
      "-7"
    ],
  },
  {
    name: "染色法判定二分图",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
vector<int> g[N];
int color[N];                           // -1 未染色，0 / 1 两种颜色

bool colorize(int u, int c){            // 把 u 染成 c 色，冲突返回 false
    color[u] = c;
    for(int v : g[u]){
        if(color[v] == -1){
            if(!colorize(v, c ^ 1)) return false;
        }else if(color[v] == c){
            return false;               // 相邻同色（自环也会在这里被抓到）
        }
    }
    return true;
}

int main(){
    auto add = [&](int u, int v){
        g[u].push_back(v);
        g[v].push_back(u);
    };
    auto reset = [&](int n){
        for(int i = 1; i <= n; i++) g[i].clear();
    };
    auto check = [&](int n) -> bool {
        fill(color, color + n + 1, -1);
        for(int i = 1; i <= n; i++)
            if(color[i] == -1 && !colorize(i, 0)) return false;
        return true;
    };

    // 偶环
    reset(4);
    add(1, 2);
    add(2, 3);
    add(3, 4);
    add(4, 1);
    cout << (check(4) ? "true" : "false") << '\n';

    // 奇环
    reset(3);
    add(1, 2);
    add(2, 3);
    add(3, 1);
    cout << (check(3) ? "true" : "false") << '\n';

    // 不连通：一个偶环 + 一个三角形
    reset(5);
    add(1, 2);
    add(3, 4);
    add(4, 5);
    add(5, 3);
    cout << (check(5) ? "true" : "false") << '\n';

    // 单点
    reset(1);
    cout << (check(1) ? "true" : "false") << '\n';

    // 自环
    reset(2);
    add(1, 1);
    cout << (check(2) ? "true" : "false") << '\n';
    return 0;
}
`,
    expect: [
      "true",
      "false",
      "false",
      "true",
      "false"
    ],
  },
  {
    name: "匈牙利算法最大匹配",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
vector<int> g[N];                       // 左部 u -> 右部 v
int matchR[N];                          // matchR[v] = 与右部 v 匹配的左部点，0 表示未匹配
int vis[N], stamp;                      // 时间戳，代替每轮 memset

bool augment(int u){
    for(int v : g[u]){
        if(vis[v] == stamp) continue;
        vis[v] = stamp;
        if(matchR[v] == 0 || augment(matchR[v])){
            matchR[v] = u;              // 匹配（必要时把原来的左部点让出来）
            return true;
        }
    }
    return false;
}
int max_matching(int n1){               // 左部结点 1..n1，返回最大匹配数
    int ans = 0;
    for(int u = 1; u <= n1; u++){
        ++stamp;                        // 新一轮增广，右部点重新可用
        if(augment(u)) ++ans;
    }
    return ans;
}

int main(){
    auto add = [&](int u, int v){ g[u].push_back(v); };
    auto clear_left = [&](int n1){
        for(int i = 1; i <= n1; i++) g[i].clear();
    };
    auto clear_right = [&](int n2){
        fill(matchR, matchR + n2 + 1, 0);
    };

    // 需要换匹配：L1:{R1,R2}, L2:{R1}, L3:{R2}
    clear_left(3);
    clear_right(2);
    add(1, 1);
    add(1, 2);
    add(2, 1);
    add(3, 2);
    cout << max_matching(3) << '\n';

    // L1:{R1,R2}, L2:{R1}, L3:{R2}, L4:{R3}
    clear_left(4);
    clear_right(4);
    add(1, 1);
    add(1, 2);
    add(2, 1);
    add(3, 2);
    add(4, 3);
    cout << max_matching(4) << '\n';

    // 没有边
    clear_left(3);
    clear_right(2);
    cout << max_matching(3) << '\n';

    // 单条边
    clear_left(1);
    clear_right(1);
    add(1, 1);
    cout << max_matching(1) << '\n';
    return 0;
}
`,
    expect: [
      "2",
      "3",
      "0",
      "1"
    ],
  },
  {
    name: "Tarjan 强连通分量",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e5 + 10;
vector<int> g[N];
int dfn[N], low[N], timer;
int stk[N], top;
bool instk[N];
int scc_id[N], scc_size[N], scc_cnt;

void tarjan(int u){
    dfn[u] = low[u] = ++timer;
    stk[++top] = u;
    instk[u] = true;
    for(int v : g[u]){
        if(dfn[v] == 0){
            tarjan(v);
            low[u] = min(low[u], low[v]);
        }else if(instk[v]){
            low[u] = min(low[u], dfn[v]);
        }
    }
    if(low[u] == dfn[u]){               // u 是所在 SCC 的栈底
        ++scc_cnt;
        int v;
        do{
            v = stk[top--];
            instk[v] = false;
            scc_id[v] = scc_cnt;
            ++scc_size[scc_cnt];
        }while(v != u);
    }
}

int main(){
    auto reset = [&](){
        for(int i = 1; i <= 5; i++){
            g[i].clear();
            dfn[i] = low[i] = scc_id[i] = 0;
            instk[i] = false;
            scc_size[i] = 0;
        }
        timer = top = scc_cnt = 0;
    };
    auto report = [&](){
        vector<int> sizes;
        for(int i = 1; i <= scc_cnt; i++) sizes.push_back(scc_size[i]);
        sort(sizes.rbegin(), sizes.rend());
        cout << scc_cnt;
        for(int s : sizes) cout << ' ' << s;
        cout << '\n';
    };

    // 两个 SCC：{1,2,3} 与 {4,5}
    reset();
    g[1].push_back(2);
    g[2].push_back(3);
    g[3].push_back(1);
    g[3].push_back(4);
    g[4].push_back(5);
    g[5].push_back(4);
    for(int i = 1; i <= 5; i++)
        if(dfn[i] == 0) tarjan(i);
    report();

    // 有向无环图：每个点单独成一个 SCC
    reset();
    g[1].push_back(2);
    g[2].push_back(3);
    for(int i = 1; i <= 3; i++)
        if(dfn[i] == 0) tarjan(i);
    report();

    // 单点
    reset();
    for(int i = 1; i <= 1; i++)
        if(dfn[i] == 0) tarjan(i);
    report();
    return 0;
}
`,
    expect: [
      "2 3 2",
      "3 1 1 1",
      "1 1"
    ],
  },
  {
    name: "线性筛 + 欧拉函数",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e6 + 10;
int primes[N], cnt;
int phi[N];
bool is_composite[N];

void linear_sieve(int n){               // 同时求出 1..n 的质数与 phi[1..n]
    phi[1] = 1;
    for(int i = 2; i <= n; i++){
        if(!is_composite[i]){
            primes[cnt++] = i;
            phi[i] = i - 1;
        }
        for(int j = 0; j < cnt && (long long)i * primes[j] <= n; j++){
            int p = primes[j];
            is_composite[i * p] = true;
            if(i % p == 0){             // p 是 i 的最小质因子
                phi[i * p] = phi[i] * p;
                break;
            }else{
                phi[i * p] = phi[i] * (p - 1);
            }
        }
    }
}

int main(){
    linear_sieve(30);
    cout << cnt;
    for(int i = 0; i < cnt; i++) cout << ' ' << primes[i];
    cout << '\n';
    for(int i = 1; i <= 10; i++){
        cout << phi[i];
        if(i == 10) cout << '\n';
        else cout << ' ';
    }

    // 边界 n = 1：先清掉上一轮状态（模板正常使用时只需调用一次）
    cnt = 0;
    fill(is_composite, is_composite + 2, false);
    phi[1] = 0;
    linear_sieve(1);
    cout << cnt << ' ' << phi[1] << '\n';
    return 0;
}
`,
    expect: [
      "10 2 3 5 7 11 13 17 19 23 29",
      "1 1 2 2 4 2 6 4 6 4",
      "0 1"
    ],
  },
  {
    name: "试除法分解质因数",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

vector<pair<int,int>> factorize(int x){ // 返回 {质因子, 指数}，x >= 1
    vector<pair<int,int>> res;
    for(int i = 2; (long long)i * i <= x; i++){
        if(x % i == 0){
            int e = 0;
            while(x % i == 0){
                x /= i;
                ++e;
            }
            res.push_back({i, e});
        }
    }
    if(x > 1) res.push_back({x, 1});    // 剩下的 x 本身是质数
    return res;
}

int main(){
    int xs[] = {1, 2, 12, 97, 360, 1000000000, 1000000007};
    for(int x : xs){
        auto f = factorize(x);
        cout << x << ':';
        if(f.empty()) cout << " none";
        for(auto [p, e] : f) cout << ' ' << p << '^' << e;
        cout << '\n';
    }
    return 0;
}
`,
    expect: [
      "1: none",
      "2: 2^1",
      "12: 2^2 3^1",
      "97: 97^1",
      "360: 2^3 3^2 5^1",
      "1000000000: 2^9 5^9",
      "1000000007: 1000000007^1"
    ],
  },
  {
    name: "快速幂与乘法逆元",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

long long qpow(long long a, long long k, long long mod){
    long long res = 1 % mod;
    a = (a % mod + mod) % mod;          // 支持负底数
    while(k > 0){
        if(k & 1) res = res * a % mod;
        a = a * a % mod;
        k >>= 1;
    }
    return res;
}
long long mod_inv(long long a, long long p){    // p 为质数，且 a % p != 0
    return qpow(a, p - 2, p);           // 费马小定理
}

int main(){
    const long long MOD = 1000000007LL;
    cout << qpow(2, 10, 1000000007LL) << '\n';
    cout << qpow(2, 1000000000000000000LL, 998244353LL) << '\n';
    cout << qpow(2, 0, 7) << '\n';
    cout << qpow(-2, 3, 5) << '\n';
    cout << qpow(2, 10, 1) << '\n';
    cout << mod_inv(3, 1000000007LL) << '\n';
    cout << mod_inv(2, 998244353LL) << '\n';
    cout << mod_inv(123456789LL, MOD) << '\n';
    return 0;
}
`,
    expect: [
      "1024",
      "242199768",
      "1",
      "2",
      "0",
      "333333336",
      "499122177",
      "18633540"
    ],
  },
  {
    name: "扩展欧几里得",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

long long exgcd(long long a, long long b, long long &x, long long &y){
    if(b == 0){
        x = 1;
        y = 0;
        return a;
    }
    long long x1, y1;
    long long g = exgcd(b, a % b, x1, y1);
    x = y1;
    y = x1 - (a / b) * y1;
    return g;
}
// 求 a 在模 m 下的逆元（要求 gcd(a, m) == 1）：
// long long x, y; exgcd(a, m, x, y); long long inv = (x % m + m) % m;

int main(){
    const long long MOD = 1000000007LL;
    long long x, y, g;

    g = exgcd(12, 18, x, y);
    cout << g << ' ' << x << ' ' << y << '\n';

    g = exgcd(1, 0, x, y);
    cout << g << ' ' << x << ' ' << y << '\n';

    g = exgcd(3, MOD, x, y);
    long long inv3 = (x % MOD + MOD) % MOD;
    cout << g << ' ' << inv3 << ' ' << (3 * inv3 % MOD) << '\n';

    g = exgcd(123456789LL, MOD, x, y);
    long long invA = (x % MOD + MOD) % MOD;
    cout << g << ' ' << invA << ' ' << (123456789LL * invA % MOD) << '\n';

    g = exgcd(2, 4, x, y);
    cout << g << ' ' << (2 * x + 4 * y == g ? 1 : 0) << '\n';
    return 0;
}
`,
    expect: [
      "6 -1 1",
      "1 1 0",
      "1 333333336 1",
      "1 18633540 1",
      "2 1"
    ],
  },
  {
    name: "高斯消元（浮点）",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 110;
const double EPS = 1e-9;
double a[N][N];                         // a[i][1..n] 为系数，a[i][n+1] 为常数项

int gauss(int n){                       // 0 唯一解；1 无穷多解；2 无解
    int r = 1;
    for(int c = 1; c <= n; c++){
        int t = r;
        for(int i = r; i <= n; i++)
            if(fabs(a[i][c]) > fabs(a[t][c])) t = i;
        if(fabs(a[t][c]) < EPS) continue;       // 该列没有主元
        for(int j = c; j <= n + 1; j++) swap(a[t][j], a[r][j]);
        for(int j = n + 1; j >= c; j--) a[r][j] /= a[r][c];
        for(int i = 1; i <= n; i++){
            if(i == r || fabs(a[i][c]) < EPS) continue;
            for(int j = n + 1; j >= c; j--)
                a[i][j] -= a[r][j] * a[i][c];
        }
        ++r;
    }
    if(r <= n){                         // 秩小于 n
        for(int i = r; i <= n; i++){
            bool all_zero = true;
            for(int j = 1; j <= n; j++)
                if(fabs(a[i][j]) > EPS){ all_zero = false; break; }
            if(all_zero && fabs(a[i][n + 1]) > EPS) return 2;   // 0 = 非零
        }
        return 1;                       // 有效方程不足，无穷多解
    }
    return 0;                           // 唯一解：a[i][n+1]
}

int main(){
    auto load = [&](const vector<vector<double>>& m){
        int n = (int)m.size();
        for(int i = 1; i <= n; i++)
            for(int j = 1; j <= n + 1; j++)
                a[i][j] = m[i - 1][j - 1];
    };
    auto show = [&](int n){
        for(int i = 1; i <= n; i++){
            double v = a[i][n + 1];
            if(fabs(v) < 5e-9) v = 0;       // 避免输出 -0.00
            cout << fixed << setprecision(2) << v;
            if(i == n) cout << '\n';
            else cout << ' ';
        }
    };

    // 唯一解：x=2, y=3, z=-1
    load({{2, 1, -1, 8}, {-3, -1, 2, -11}, {-2, 1, 2, -3}});
    int r = gauss(3);
    cout << r << '\n';
    if(r == 0) show(3);

    // 需要换主元：y=1, x=1
    load({{0, 1, 1}, {1, 1, 2}});
    r = gauss(2);
    cout << r << '\n';
    if(r == 0) show(2);

    // 无解：x+y=2 与 2x+2y=5
    load({{1, 1, 2}, {2, 2, 5}});
    cout << gauss(2) << '\n';

    // 无穷多解：x+y=1 与 2x+2y=2
    load({{1, 1, 1}, {2, 2, 2}});
    cout << gauss(2) << '\n';

    // 一元方程：3x=6
    load({{3, 6}});
    r = gauss(1);
    cout << r << '\n';
    if(r == 0) show(1);
    return 0;
}
`,
    expect: [
      "0",
      "2.00 3.00 -1.00",
      "0",
      "1.00 1.00",
      "2",
      "1",
      "0",
      "2.00"
    ],
  },
  {
    name: "组合数预处理",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

const int N = 1e6 + 10;
const long long MOD = 1e9 + 7;
long long fact[N], inv_fact[N];

long long mod_pow(long long a, long long k){
    long long res = 1;
    while(k > 0){
        if(k & 1) res = res * a % MOD;
        a = a * a % MOD;
        k >>= 1;
    }
    return res;
}
void init_comb(int n){                  // n < MOD；预处理 0..n 的阶乘与阶乘逆元
    fact[0] = 1;
    for(int i = 1; i <= n; i++) fact[i] = fact[i - 1] * i % MOD;
    inv_fact[n] = mod_pow(fact[n], MOD - 2);
    for(int i = n; i >= 1; i--) inv_fact[i - 1] = inv_fact[i] * i % MOD;
}
long long C(int n, int k){
    if(k < 0 || k > n) return 0;
    return fact[n] * inv_fact[k] % MOD * inv_fact[n - k] % MOD;
}

int main(){
    init_comb(1000000);
    cout << C(0, 0) << ' ' << C(5, 0) << ' ' << C(5, 2) << ' '
         << C(5, 5) << ' ' << C(5, 6) << ' ' << C(5, -1) << '\n';
    cout << C(10, 3) << '\n';
    cout << C(1000000, 500000) << '\n';
    cout << C(1000000, 0) << ' ' << C(1000000, 1000000) << '\n';
    return 0;
}
`,
    expect: [
      "1 1 10 1 0 0",
      "120",
      "996692777",
      "1 1"
    ],
  },
  {
    name: "容斥原理计数",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

long long count_divisible(long long m, const vector<long long>& p){
    // 1..m 中能被 p 里至少一个数整除的个数；p 中元素必须两两互质（通常是互异质数）
    int k = (int)p.size();
    long long ans = 0;
    for(int mask = 1; mask < (1 << k); mask++){
        long long prod = 1;
        int bits = 0;
        for(int i = 0; i < k; i++){
            if(mask >> i & 1){
                ++bits;
                if(prod > m / p[i]){    // 乘积超过 m 就不用再算，同时防止溢出
                    prod = m + 1;
                    break;
                }
                prod *= p[i];
            }
        }
        if(prod > m) continue;
        long long cnt = m / prod;
        if(bits & 1) ans += cnt;
        else ans -= cnt;
    }
    return ans;
}

int main(){
    cout << count_divisible(100, {2, 3, 5}) << '\n';
    cout << count_divisible(1, {2, 3}) << '\n';
    cout << count_divisible(10, {2, 3, 5, 7}) << '\n';
    cout << count_divisible(10, {}) << '\n';
    cout << count_divisible(10, {2}) << '\n';
    cout << count_divisible(0, {2, 3, 5}) << '\n';
    vector<long long> p = {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53};
    cout << count_divisible(1000000000000000000LL, p) << '\n';
    return 0;
}
`,
    expect: [
      "74",
      "0",
      "9",
      "0",
      "5",
      "0",
      "863912965715769534"
    ],
  },
  {
    name: "Nim 游戏",
    code: String.raw`#include <bits/stdc++.h>
using namespace std;

bool nim_win(const vector<long long>& piles){
    long long x = 0;
    for(long long a : piles) x ^= a;
    return x != 0;                      // 异或和非 0 先手必胜
}

int main(){
    vector<vector<long long>> tests = {
        {1, 2, 3}, {1, 1}, {5}, {}, {1, 2, 4}, {7, 7, 7},
        {1000000000LL, 999999999LL},
        {1000000000000000000LL, 5, 1000000000000000000LL},
        {1, 2, 3, 4, 5}
    };
    for(const auto& piles : tests)
        cout << (nim_win(piles) ? "win" : "lose") << '\n';
    return 0;
}
`,
    expect: [
      "lose",
      "lose",
      "win",
      "lose",
      "win",
      "win",
      "win",
      "win",
      "win"
    ],
  },
];
