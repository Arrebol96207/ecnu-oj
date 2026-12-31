// 模板速查数据：AcWing 基础课 / 提高课常见知识点，供浏览器与 Node 测试共用。
(function(root, data){
  if (typeof module === 'object' && module.exports) module.exports = data;
  else root.OJ_TEMPLATES = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, [
  {
    "name": "万能开头",
    "hint": "多组输入 / long long / 关同步",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\nint main(){\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int n;\n    while(cin >> n){          // 多组输入：往年一半以上题目都要这样写\n        // solve(n);\n    }\n    return 0;\n}\n",
    "category": "通用",
    "course": "基础课"
  },
  {
    "name": "前缀和",
    "hint": "一维区间和 O(1)",
    "code": "// 前缀和：区间 [l, r] 的和 = pre[r] - pre[l-1]\nvector<ll> pre(n + 1, 0);\nfor(int i = 0; i < n; i++) pre[i+1] = pre[i] + a[i];\n// 字符前缀和（2020 字符串查询）：pre[i][j] = 前 i 个字符里字母 j 的个数\n// int pre[50001][26];\n// for(int i=1;i<=len;i++)\n//     for(int j=0;j<26;j++)\n//         pre[i][j] = pre[i-1][j] + (j == s[i-1]-'a' ? 1 : 0);\n",
    "category": "基础算法",
    "course": "基础课"
  },
  {
    "name": "滑动窗口",
    "hint": "最长无重复子串",
    "code": "// 滑动窗口（最长型）：2021 最长美丽子串\nint last_pos[128];\nmemset(last_pos, -1, sizeof(last_pos));\nint left = 0, max_len = 0;\nfor(int right = 0; right < n; right++){\n    unsigned char c = s[right];\n    if(last_pos[c] >= left) left = last_pos[c] + 1;\n    last_pos[c] = right;\n    max_len = max(max_len, right - left + 1);\n}\ncout << max_len << endl;\n",
    "category": "基础算法",
    "course": "基础课"
  },
  {
    "name": "二分答案",
    "hint": "求最小可行 T / 按值二分",
    "code": "// 二分答案：check(T) 单调即可二分（2024 基建高手）\nll lo = 0, hi = (ll)1e18, ans = -1;\nwhile(lo <= hi){\n    ll mid = lo + (hi - lo) / 2;      // 防溢出写法\n    if(check(mid)){ ans = mid; hi = mid - 1; }\n    else lo = mid + 1;\n}\ncout << ans << endl;\n// 变体：求第 K 大 → 按值二分 + 计数 count_ge(mid)（2022 乘法）\n",
    "category": "基础算法",
    "course": "基础课"
  },
  {
    "name": "单调栈",
    "hint": "左侧第一个更大元素",
    "code": "// 单调栈：左侧第一个更大元素（2024 排列删除）\nvector<int> left_bigger(n + 1, 0);\nstack<int> st;                        // 存下标，维护递减序列\nfor(int i = 1; i <= n; i++){\n    while(!st.empty() && p[st.top()] <= p[i]) st.pop();\n    left_bigger[i] = st.empty() ? 0 : st.top();\n    st.push(i);\n}\n",
    "category": "数据结构",
    "course": "基础课"
  },
  {
    "name": "并查集 DSU",
    "hint": "路径压缩 + 按秩合并",
    "code": "// 用法：DSU dsu(n);  dsu.unite(u, v);   dsu.find(x)\n",
    "pre": "// 并查集（2025 新重点，必须默写）\nstruct DSU {\n    vector<int> parent, rnk;\n    DSU(int n): parent(n + 1), rnk(n + 1, 1){\n        for(int i = 1; i <= n; i++) parent[i] = i;\n    }\n    int find(int x){ return parent[x] == x ? x : parent[x] = find(parent[x]); }\n    bool unite(int x, int y){\n        x = find(x); y = find(y);\n        if(x == y) return false;\n        if(rnk[x] < rnk[y]) swap(x, y);\n        parent[y] = x; rnk[x] += rnk[y];\n        return true;\n    }\n};",
    "category": "数据结构",
    "course": "基础课"
  },
  {
    "name": "Kruskal 最小生成树",
    "hint": "边排序 + DSU",
    "code": "// Kruskal：边按权排序，能合并就选，用了 n-1 条边即成 MST\nvector<Edge> edges;   // 记得读入边：cin >> u >> v >> w; edges.push_back({u, v, w});\nsort(edges.begin(), edges.end(), [](const Edge& a, const Edge& b){ return a.w < b.w; });\nll mst = 0; int used = 0;\nfor(auto &e : edges){\n    if(dsu.unite(e.u, e.v)){ mst += e.w; if(++used == n - 1) break; }\n}\ncout << mst << endl;\n",
    "pre": "// Kruskal 用到的边：按权排序后能合并就选\nstruct Edge { int u, v; ll w; };",
    "category": "搜索与图论",
    "course": "基础课"
  },
  {
    "name": "LCA 倍增",
    "hint": "深度对齐 + 路径最大边",
    "code": "// LCA 倍增（2025 软工图论）：LOG = 20（n <= 1e5）\nconst int LOG = 20;\n// up[k][v] = v 的 2^k 级祖先；mx[k][v] = 这段路径上的最大边权\nfor(int k = 1; k < LOG; k++)\n    for(int v = 1; v <= n; v++){\n        int mid = up[k-1][v];\n        up[k][v] = up[k-1][mid];\n        mx[k][v] = max(mx[k-1][v], mx[k-1][mid]);\n    }\n// 查询：先把深的跳到同深度（顺手取 max），再一起往上跳\n",
    "category": "搜索与图论",
    "course": "提高课"
  },
  {
    "name": "BFS 网格",
    "hint": "迷宫 / 滑冰",
    "code": "// BFS（2025 滑冰）：网格最短路\nint dx[] = {-1, 1, 0, 0}, dy[] = {0, 0, -1, 1};\nqueue<array<int,3>> q;                 // {x, y, steps}\nq.push({sx, sy, 0});\nvisited[sx][sy] = true;\nwhile(!q.empty()){\n    auto [x, y, steps] = q.front(); q.pop();\n    if(x == ex && y == ey){ cout << steps << endl; return 0; }\n    for(int d = 0; d < 4; d++){\n        int nx = x + dx[d], ny = y + dy[d];\n        if(nx < 0 || nx >= n || ny < 0 || ny >= m) continue;\n        if(visited[nx][ny] || grid[nx][ny] == '#') continue;\n        visited[nx][ny] = true;\n        q.push({nx, ny, steps + 1});\n    }\n}\ncout << -1 << endl;                    // 队列空还没到终点\n",
    "category": "搜索与图论",
    "course": "基础课"
  },
  {
    "name": "结构体排序",
    "hint": "多关键字比较器",
    "code": "sort(v.begin(), v.end(), cmp);\n// 降序另一种写法：sort(v.begin(), v.end(), greater<int>());\n",
    "pre": "// 结构体 + 自定义比较器（2025 软工扑克题核心）\nstruct Player { string name; vector<int> cards; int type, max_val; };\nbool cmp(const Player& a, const Player& b){\n    if(a.type != b.type) return a.type > b.type;        // 先比牌型\n    if(a.max_val != b.max_val) return a.max_val > b.max_val;\n    for(size_t i = 0; i < a.cards.size(); i++)\n        if(a.cards[i] != b.cards[i]) return a.cards[i] > b.cards[i];\n    return a.name < b.name;                              // 最后比字典序\n}",
    "category": "基础算法",
    "course": "基础课"
  },
  {
    "name": "素数筛 + gcd",
    "hint": "埃氏筛 / 容斥前置",
    "code": "// 埃氏筛 + gcd/lcm（2023 整数分解、2024 计数问题）\nvector<bool> is_prime(N + 1, true);\nis_prime[0] = is_prime[1] = false;\nfor(int i = 2; i * i <= N; i++)\n    if(is_prime[i])\n        for(int j = i * i; j <= N; j += i) is_prime[j] = false;\n\nll lcm = a / gcd(a, b) * b;             // 先除后乘防溢出\n",
    "pre": "ll gcd(ll a, ll b){ while(b){ a %= b; swap(a, b); } return a; }",
    "category": "数学知识",
    "course": "基础课"
  },
  {
    "name": "完全背包",
    "hint": "拆分成素数之和的方案数",
    "code": "// 完全背包计数（2023 整数分解）\nvector<ll> dp(n + 1, 0);\ndp[0] = 1;                              // 拆出 0 有 1 种方案\nfor(int p : primes)                     // 外层物品\n    for(int i = p; i <= n; i++)         // 内层正序 = 完全背包\n        dp[i] += dp[i - p];\ncout << dp[n] << endl;\n",
    "category": "动态规划",
    "course": "基础课"
  },
  {
    "name": "位运算技巧",
    "hint": "取位 / 交换位 / popcount",
    "code": "// 位运算常用技巧（2020/2022/2025 反复考）\nint bit = (x >> i) & 1;                 // 取第 i 位\nx ^= (1 << i); x ^= (1 << j);           // 交换第 i、j 位（两位不同时）\n__builtin_popcount(mask);               // 二进制中 1 的个数（2024 容斥子集枚举）\n// 转二进制串（高位在前）：逐位 %2 再 reverse\n// 2025 二进制题都建立在「转成 32 位二进制串再处理」上\n",
    "category": "基础算法",
    "course": "基础课"
  },
  {
    "name": "快速排序",
    "category": "基础算法",
    "course": "基础课",
    "hint": "手写快排：取中间值为基准，平均 O(n log n)，最坏 O(n^2)",
    "pre": "// 快速排序：分治，平均 O(n log n)，最坏 O(n^2)\nvoid quick_sort(vector<int>& a, int l, int r){\n    if(l >= r) return;\n    int i = l - 1, j = r + 1, x = a[(l + r) / 2];   // 基准取中间\n    while(i < j){\n        do i++; while(a[i] < x);\n        do j--; while(a[j] > x);\n        if(i < j) swap(a[i], a[j]);\n    }\n    quick_sort(a, l, j);\n    quick_sort(a, j + 1, r);\n}",
    "code": "// 读入 n 个数并升序排序\nint n;\ncin >> n;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\nquick_sort(a, 0, n - 1);\nfor(int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? '\\n' : ' ');"
  },
  {
    "name": "归并排序",
    "category": "基础算法",
    "course": "基础课",
    "hint": "手写归并：临时数组合并两个有序段，稳定 O(n log n)",
    "pre": "// 归并排序：分治 + 临时数组，稳定，O(n log n)\nvector<int> merge_tmp;\nvoid merge_sort(vector<int>& a, int l, int r){\n    if(l >= r) return;\n    int mid = l + (r - l) / 2;\n    merge_sort(a, l, mid);\n    merge_sort(a, mid + 1, r);\n    int i = l, j = mid + 1, k = 0;\n    while(i <= mid && j <= r)\n        merge_tmp[k++] = a[i] <= a[j] ? a[i++] : a[j++];   // <= 保证稳定\n    while(i <= mid) merge_tmp[k++] = a[i++];\n    while(j <= r) merge_tmp[k++] = a[j++];\n    for(int t = 0; t < k; t++) a[l + t] = merge_tmp[t];\n}",
    "code": "// 读入 n 个数并升序排序\nint n;\ncin >> n;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\nmerge_tmp.assign(n, 0);             // 临时数组和 a 一样大\nmerge_sort(a, 0, n - 1);\nfor(int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? '\\n' : ' ');"
  },
  {
    "name": "整数二分（lower/upper）",
    "category": "基础算法",
    "course": "基础课",
    "hint": "手写 lower_bound / upper_bound：第一个 >= x、第一个 > x 的位置",
    "pre": "// 升序数组 a（下标 0..n-1）；返回值在 [0, n] 内，找不到时返回 n\nint lower_bound_idx(const vector<int>& a, int x){   // 第一个 >= x 的位置\n    int l = 0, r = (int)a.size();\n    while(l < r){\n        int mid = l + (r - l) / 2;\n        if(a[mid] >= x) r = mid;\n        else l = mid + 1;\n    }\n    return l;\n}\nint upper_bound_idx(const vector<int>& a, int x){   // 第一个 > x 的位置\n    int l = 0, r = (int)a.size();\n    while(l < r){\n        int mid = l + (r - l) / 2;\n        if(a[mid] > x) r = mid;\n        else l = mid + 1;\n    }\n    return l;\n}",
    "code": "// 读入 n 个升序整数和 x，输出 x 的首次位置、末次位置的后一位、出现次数\nint n, x;\ncin >> n >> x;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\nint L = lower_bound_idx(a, x);      // 第一个 >= x 的下标\nint R = upper_bound_idx(a, x);      // 第一个 > x 的下标\ncout << L << \" \" << R << \" \" << (R - L) << endl;"
  },
  {
    "name": "实数二分",
    "category": "基础算法",
    "course": "基础课",
    "hint": "浮点数二分：以开平方为例，固定迭代 100 次避免精度卡死",
    "pre": "// 实数二分：求 x 的平方根（x >= 0）\n// 不用 r - l > eps 判断，固定迭代 100 次，避免浮点精度卡死\ndouble sqrt_bin(double x){\n    double l = 0, r = (x < 1 ? 1 : x);      // 0 <= x < 1 时答案也在 [0, 1] 内\n    for(int i = 0; i < 100; i++){\n        double mid = (l + r) / 2;\n        if(mid * mid >= x) r = mid;         // mid 太大了，答案在 [l, mid]\n        else l = mid;\n    }\n    return (l + r) / 2;\n}",
    "code": "// 读入非负实数 x，输出它的平方根（保留 6 位小数）\ndouble x;\ncin >> x;\ncout << fixed << setprecision(6) << sqrt_bin(x) << endl;"
  },
  {
    "name": "高精度加法",
    "category": "基础算法",
    "course": "基础课",
    "hint": "大整数加法：string 读入、倒序逐位相加、处理进位",
    "pre": "// 高精度加法：A、B 是非负整数字符串，返回 A + B\nstring add_big(const string& A, const string& B){\n    vector<int> a, b, c;\n    for(int i = (int)A.size() - 1; i >= 0; i--) a.push_back(A[i] - '0');   // 倒序存，低位在前\n    for(int i = (int)B.size() - 1; i >= 0; i--) b.push_back(B[i] - '0');\n    int t = 0;                                   // 进位\n    for(size_t i = 0; i < a.size() || i < b.size(); i++){\n        if(i < a.size()) t += a[i];\n        if(i < b.size()) t += b[i];\n        c.push_back(t % 10);\n        t /= 10;\n    }\n    if(t) c.push_back(t);                        // 最高位还有进位\n    string res;\n    for(int i = (int)c.size() - 1; i >= 0; i--) res += char('0' + c[i]);\n    int p = 0;                                   // 去掉前导 0（例如 001 + 002）\n    while(p + 1 < (int)res.size() && res[p] == '0') p++;\n    return res.substr(p);\n}",
    "code": "// 读入两个非负整数字符串（可以超过 long long），输出 A + B\nstring A, B;\ncin >> A >> B;\ncout << add_big(A, B) << endl;"
  },
  {
    "name": "高精度乘法",
    "category": "基础算法",
    "course": "基础课",
    "hint": "大整数乘法：竖式，结果的第 i+j 位累加 a[i]*b[j]",
    "pre": "// 高精度乘法：A、B 是非负整数字符串，返回 A * B\nstring mul_big(const string& A, const string& B){\n    if(A.empty() || B.empty()) return \"0\";\n    int n = (int)A.size(), m = (int)B.size();\n    vector<int> c(n + m, 0);                     // c[0] 是个位（倒序）\n    for(int i = 0; i < n; i++){\n        int x = A[n - 1 - i] - '0';              // A 的倒数第 i 位\n        for(int j = 0; j < m; j++)\n            c[i + j] += x * (B[m - 1 - j] - '0');   // 第 i+j 位累加\n    }\n    for(int i = 0; i + 1 < n + m; i++){          // 从低位向高位进位\n        c[i + 1] += c[i] / 10;\n        c[i] %= 10;\n    }\n    int hi = n + m - 1;\n    while(hi > 0 && c[hi] == 0) hi--;            // 去掉前导 0\n    string res;\n    for(int i = hi; i >= 0; i--) res += char('0' + c[i]);\n    return res;\n}",
    "code": "// 读入两个非负整数字符串（可以超过 long long），输出 A * B\nstring A, B;\ncin >> A >> B;\ncout << mul_big(A, B) << endl;"
  },
  {
    "name": "二维前缀和",
    "category": "基础算法",
    "course": "基础课",
    "hint": "二维前缀和：容斥 O(1) 求子矩阵和，下标从 1 开始",
    "code": "// 读入 n 行 m 列的矩阵 a（下标 1..n, 1..m），再读 q 次询问 (x1,y1,x2,y2)\nint n, m, q;\ncin >> n >> m >> q;\nvector<vector<ll>> a(n + 1, vector<ll>(m + 1, 0));\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++) cin >> a[i][j];\n\n// 构造前缀和：s[i][j] = 左上角 (1,1) 到 (i,j) 的矩阵和\nvector<vector<ll>> s(n + 1, vector<ll>(m + 1, 0));\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++)\n        s[i][j] = s[i - 1][j] + s[i][j - 1] - s[i - 1][j - 1] + a[i][j];\n\nwhile(q--){\n    int x1, y1, x2, y2;\n    cin >> x1 >> y1 >> x2 >> y2;\n    // 子矩阵和 = 大矩形 - 上方 - 左方 + 多减的左上角\n    ll sum = s[x2][y2] - s[x1 - 1][y2] - s[x2][y1 - 1] + s[x1 - 1][y1 - 1];\n    cout << sum << endl;\n}"
  },
  {
    "name": "一维差分",
    "category": "基础算法",
    "course": "基础课",
    "hint": "一维差分：区间整体加 v 只改 d[l]、d[r+1]，最后前缀和还原",
    "code": "// 读入 n 个数 a[1..n] 和 m 次操作：把 a[l..r] 每个数都加上 v\nint n, m;\ncin >> n >> m;\nvector<ll> a(n + 2, 0);\nfor(int i = 1; i <= n; i++) cin >> a[i];\n\n// 差分数组 d[i] = a[i] - a[i-1]\nvector<ll> d(n + 2, 0);\nfor(int i = 1; i <= n; i++) d[i] = a[i] - a[i - 1];\n\nwhile(m--){\n    int l, r;\n    ll v;\n    cin >> l >> r >> v;\n    d[l] += v;                           // 区间加 v，只改两个点\n    d[r + 1] -= v;                       // r+1 可能是 n+1，所以数组开到 n+2\n}\n\n// 对差分数组求前缀和，还原操作后的 a\nll cur = 0;\nfor(int i = 1; i <= n; i++){\n    cur += d[i];\n    a[i] = cur;\n}\nfor(int i = 1; i <= n; i++) cout << a[i] << (i == n ? '\\n' : ' ');"
  },
  {
    "name": "二维差分",
    "category": "基础算法",
    "course": "基础课",
    "hint": "二维差分：子矩阵加 v 改四个角，最后二维前缀和还原",
    "code": "// 读入 n 行 m 列矩阵 a（下标 1..n, 1..m）和 q 次操作：子矩阵 (x1,y1)~(x2,y2) 每个数加 v\nint n, m, q;\ncin >> n >> m >> q;\nvector<vector<ll>> a(n + 2, vector<ll>(m + 2, 0));\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++) cin >> a[i][j];\n\n// 由原矩阵构造二维差分 d\nvector<vector<ll>> d(n + 2, vector<ll>(m + 2, 0));\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++)\n        d[i][j] = a[i][j] - a[i - 1][j] - a[i][j - 1] + a[i - 1][j - 1];\n\nwhile(q--){\n    int x1, y1, x2, y2;\n    ll v;\n    cin >> x1 >> y1 >> x2 >> y2 >> v;\n    d[x1][y1] += v;                      // 四个角做容斥修改\n    d[x2 + 1][y1] -= v;\n    d[x1][y2 + 1] -= v;\n    d[x2 + 1][y2 + 1] += v;\n}\n\n// 对 d 求二维前缀和，还原操作后的矩阵\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++)\n        d[i][j] += d[i - 1][j] + d[i][j - 1] - d[i - 1][j - 1];\n\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++) cout << d[i][j] << (j == m ? '\\n' : ' ');"
  },
  {
    "name": "离散化",
    "category": "基础算法",
    "course": "基础课",
    "hint": "排序去重 + lower_bound，把大数映射到 1..k 的名次",
    "code": "// 读入 n 个数 a[i]（可能很大、重复），离散化为 1..k 的名次\nint n;\ncin >> n;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\nvector<int> vals = a;                        // 所有出现过的值\nsort(vals.begin(), vals.end());\nvals.erase(unique(vals.begin(), vals.end()), vals.end());   // 排序 + 去重\nvector<int> rk(n);                           // rk[i] = a[i] 离散化后的名次\nfor(int i = 0; i < n; i++)\n    rk[i] = (int)(lower_bound(vals.begin(), vals.end(), a[i]) - vals.begin()) + 1;   // 从 1 开始\nfor(int i = 0; i < n; i++) cout << rk[i] << (i + 1 == n ? '\\n' : ' ');"
  },
  {
    "name": "区间合并",
    "category": "基础算法",
    "course": "基础课",
    "hint": "按左端点排序，合并相交或端点相接的区间",
    "pre": "// 合并有交集的区间（端点相接也算相交）；返回合并后的区间，按左端点升序\nvector<pair<int, int>> merge_intervals(vector<pair<int, int>> segs){\n    sort(segs.begin(), segs.end());              // 按左端点升序，相同时按右端点升序\n    vector<pair<int, int>> merged;\n    for(auto [l, r] : segs){\n        if(merged.empty() || merged.back().second < l) merged.push_back({l, r});\n        else merged.back().second = max(merged.back().second, r);\n    }\n    return merged;\n}",
    "code": "// 读入 n 个区间 [l, r]，输出合并后的区间个数和每个区间\nint n;\ncin >> n;\nvector<pair<int, int>> segs(n);\nfor(int i = 0; i < n; i++) cin >> segs[i].first >> segs[i].second;\nvector<pair<int, int>> merged = merge_intervals(segs);\ncout << merged.size() << endl;\nfor(auto [l, r] : merged) cout << l << \" \" << r << endl;"
  },
  {
    "name": "单调队列（滑动窗口最值）",
    "category": "数据结构",
    "course": "基础课",
    "hint": "单调队列：队头过期就弹、队尾不够优就弹，O(n) 求窗口最小值",
    "pre": "// 单调队列：返回 a 中每个长度为 k 的窗口的最小值（共 n-k+1 个）\nvector<int> window_min(const vector<int>& a, int k){\n    int n = (int)a.size();\n    vector<int> q(n), res;                  // q 里存下标，hh..tt 是当前队列\n    int hh = 0, tt = -1;\n    for(int i = 0; i < n; i++){\n        while(hh <= tt && q[hh] < i - k + 1) hh++;      // 队头滑出窗口\n        while(hh <= tt && a[q[tt]] >= a[i]) tt--;       // 队尾不够小就弹出\n        q[++tt] = i;\n        if(i >= k - 1) res.push_back(a[q[hh]]);         // 队头是当前窗口最小值\n    }\n    return res;\n}",
    "code": "// 读入 n 和窗口长度 k，再读入 n 个数，输出每个长度为 k 的窗口的最小值\nint n, k;\ncin >> n >> k;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\nvector<int> mins = window_min(a, k);\nfor(int i = 0; i < (int)mins.size(); i++)\n    cout << mins[i] << (i + 1 == (int)mins.size() ? '\\n' : ' ');"
  },
  {
    "name": "单链表（数组模拟）",
    "category": "数据结构",
    "course": "基础课",
    "hint": "数组模拟单链表：e[] 存值、ne[] 存后继，head 是头指针",
    "pre": "// 单链表（数组模拟）：head 是头指针，e[i] 存值，ne[i] 存下一个位置，idx 是下一个可用位置\nconst int LIST_N = 100010;\nint head, e[LIST_N], ne[LIST_N], idx;\nvoid init_list(){ head = -1; idx = 0; }                                   // 空链表\nvoid push_front(int x){ e[idx] = x; ne[idx] = head; head = idx; idx++; }  // 头插\nvoid insert_after(int k, int x){ e[idx] = x; ne[idx] = ne[k]; ne[k] = idx; idx++; }  // 在下标 k 后插 x\nvoid erase_after(int k){ if(ne[k] != -1) ne[k] = ne[ne[k]]; }             // 删除下标 k 的后继",
    "code": "// 支持 m 次操作：H x 头插；D k 删除第 k 个插入的数（k=0 删除头结点）；I k x 在第 k 个插入的数后插入 x\nint m;\ncin >> m;\ninit_list();\nwhile(m--){\n    char op;\n    int k, x;\n    cin >> op;\n    if(op == 'H'){\n        cin >> x;\n        push_front(x);\n    } else if(op == 'D'){\n        cin >> k;\n        if(k == 0){ if(head != -1) head = ne[head]; }   // 删除头结点\n        else erase_after(k - 1);                        // 第 k 个插入的数下标是 k-1\n    } else {                                            // op == 'I'\n        cin >> k >> x;\n        insert_after(k - 1, x);\n    }\n}\nfor(int i = head; i != -1; i = ne[i]) cout << e[i] << (ne[i] == -1 ? '\\n' : ' ');"
  },
  {
    "name": "双链表（数组模拟）",
    "category": "数据结构",
    "course": "基础课",
    "hint": "数组模拟双链表：左右哨兵 + l[]/r[] 指针，插入删除 O(1)",
    "pre": "// 双链表（数组模拟）：0 是左哨兵，1 是右哨兵；dl_e[i] 存值，dl_l[i]/dl_r[i] 是左右指针\nconst int DLIST_N = 100010;\nint dl_e[DLIST_N], dl_l[DLIST_N], dl_r[DLIST_N], dl_idx;\nvoid init_dlist(){ dl_r[0] = 1; dl_l[1] = 0; dl_idx = 2; }   // 一开始只有两个哨兵\nvoid insert_right(int k, int x){          // 在下标为 k 的结点右边插入 x\n    dl_e[dl_idx] = x;\n    dl_l[dl_idx] = k;\n    dl_r[dl_idx] = dl_r[k];\n    dl_l[dl_r[k]] = dl_idx;\n    dl_r[k] = dl_idx;\n    dl_idx++;\n}\nvoid erase_node(int k){                   // 删除下标为 k 的结点\n    dl_r[dl_l[k]] = dl_r[k];\n    dl_l[dl_r[k]] = dl_l[k];\n}",
    "code": "// 支持 m 次操作：L x 最左插入；R x 最右插入；D k 删除第 k 个插入的数；\n// IL k x 在第 k 个插入的数左边插入 x；IR k x 在第 k 个插入的数右边插入 x\nint m;\ncin >> m;\ninit_dlist();\nwhile(m--){\n    string op;\n    int k, x;\n    cin >> op;\n    if(op == \"L\"){\n        cin >> x;\n        insert_right(0, x);                    // 左哨兵 0 的右边就是表头\n    } else if(op == \"R\"){\n        cin >> x;\n        insert_right(dl_l[1], x);              // 右哨兵 1 的左边就是表尾\n    } else if(op == \"D\"){\n        cin >> k;\n        erase_node(k + 1);                     // 第 k 个插入的数下标是 k+1（从 2 开始）\n    } else if(op == \"IL\"){\n        cin >> k >> x;\n        insert_right(dl_l[k + 1], x);          // 插在它左边 = 插在它左邻点的右边\n    } else {                                   // op == \"IR\"\n        cin >> k >> x;\n        insert_right(k + 1, x);                // 插在它右边\n    }\n}\nfor(int i = dl_r[0]; i != 1; i = dl_r[i]) cout << dl_e[i] << (dl_r[i] == 1 ? '\\n' : ' ');"
  },
  {
    "name": "Trie 字典树",
    "category": "数据结构",
    "course": "基础课",
    "hint": "Trie：从根沿字符走，son[p][c] 存儿子，cnt[p] 记以 p 结尾的单词数",
    "pre": "// Trie 字典树：son[p][c] 是结点 p 沿字符 c 走到的儿子（0 表示没有），cnt[p] 是以 p 结尾的单词数\nconst int TRIE_N = 100010;\nint son[TRIE_N][26], cnt[TRIE_N], trie_idx;   // 根结点是 0，trie_idx 从 0 开始用\nvoid trie_insert(const string& s){\n    int p = 0;\n    for(char ch : s){\n        int c = ch - 'a';\n        if(son[p][c] == 0) son[p][c] = ++trie_idx;\n        p = son[p][c];\n    }\n    cnt[p]++;\n}\nint trie_query(const string& s){\n    int p = 0;\n    for(char ch : s){\n        int c = ch - 'a';\n        if(son[p][c] == 0) return 0;          // 走不下去，说明没有这个单词\n        p = son[p][c];\n    }\n    return cnt[p];                            // 恰好以 p 结尾的单词数\n}",
    "code": "// 读入 n 次操作：I s 插入单词 s；Q s 询问 s 出现了多少次（只含小写字母）\nint n;\ncin >> n;\nwhile(n--){\n    char op;\n    string s;\n    cin >> op >> s;\n    if(op == 'I') trie_insert(s);\n    else cout << trie_query(s) << endl;\n}"
  },
  {
    "name": "堆 / 优先队列",
    "category": "数据结构",
    "course": "基础课",
    "hint": "手写小根堆：up/down 维护，插入删除 O(log n)，h[1] 是最小值",
    "pre": "// 小根堆（数组模拟，下标从 1 开始）：h[1] 永远是最小值\nconst int HEAP_N = 100010;\nint h[HEAP_N], heap_sz;\nvoid heap_up(int u){                      // 新元素上浮\n    while(u > 1 && h[u] < h[u / 2]){\n        swap(h[u], h[u / 2]);\n        u /= 2;\n    }\n}\nvoid heap_down(int u){                    // 堆顶变大后下沉\n    while(u * 2 <= heap_sz){\n        int t = u * 2;\n        if(t + 1 <= heap_sz && h[t + 1] < h[t]) t++;   // 取左右儿子里较小的\n        if(h[u] <= h[t]) break;\n        swap(h[u], h[t]);\n        u = t;\n    }\n}\nvoid heap_push(int x){ h[++heap_sz] = x; heap_up(heap_sz); }\nint heap_top(){ return h[1]; }\nvoid heap_pop(){\n    if(heap_sz == 0) return;\n    h[1] = h[heap_sz--];                  // 用最后一个元素代替堆顶\n    heap_down(1);\n}",
    "code": "// 读入 m 次操作：1 x 插入 x；2 输出最小值；3 删除最小值\nint m;\ncin >> m;\nheap_sz = 0;                              // 清空堆\nwhile(m--){\n    int op;\n    cin >> op;\n    if(op == 1){\n        int x;\n        cin >> x;\n        heap_push(x);\n    } else if(op == 2){\n        cout << heap_top() << endl;\n    } else {\n        heap_pop();\n    }\n}"
  },
  {
    "name": "拉链哈希表",
    "category": "数据结构",
    "course": "基础课",
    "hint": "拉链哈希表：取模定位桶，桶内单链表存冲突元素，平均 O(1)",
    "pre": "// 拉链哈希表：把大整数映射到 HASH_MOD 个桶里，每个桶挂一条单链表存冲突的值\nconst int HASH_MOD = 100003;                  // 取一个较大的质数，冲突更少\nint hash_head[HASH_MOD];                      // 每个桶的链表头（-1 表示空）\nint hash_val[100010], hash_next[100010];      // 链表结点\nint hash_cnt;                                 // 已用的结点数\nvoid hash_init(){\n    memset(hash_head, -1, sizeof(hash_head));\n    hash_cnt = 0;\n}\nvoid hash_insert(int x){\n    int k = (x % HASH_MOD + HASH_MOD) % HASH_MOD;    // 负数也能落到 [0, HASH_MOD)\n    hash_val[hash_cnt] = x;\n    hash_next[hash_cnt] = hash_head[k];\n    hash_head[k] = hash_cnt;\n    hash_cnt++;\n}\nbool hash_find(int x){\n    int k = (x % HASH_MOD + HASH_MOD) % HASH_MOD;\n    for(int i = hash_head[k]; i != -1; i = hash_next[i])\n        if(hash_val[i] == x) return true;\n    return false;\n}",
    "code": "// 读入 m 次操作：I x 插入 x；Q x 询问 x 是否出现过（出现过输出 Yes，否则 No）\nint m;\ncin >> m;\nhash_init();\nwhile(m--){\n    char op;\n    int x;\n    cin >> op >> x;\n    if(op == 'I') hash_insert(x);\n    else cout << (hash_find(x) ? \"Yes\" : \"No\") << endl;\n}"
  },
  {
    "name": "字符串哈希",
    "category": "字符串",
    "course": "基础课",
    "hint": "字符串哈希：前缀哈希 + 进制幂，O(1) 判断两个子串是否相等",
    "pre": "// 字符串哈希：把字符串看成 BASE 进制数，用 unsigned long long 自然溢出代替取模\nconst int BASE = 131;                           // 经验值，一般取 131 或 13331\nvector<unsigned long long> hs, pw;              // hs[i] 是前 i 个字符的哈希，pw[i] = BASE^i\nvoid hash_build(const string& s){\n    int n = (int)s.size();\n    hs.assign(n + 1, 0);\n    pw.assign(n + 1, 0);\n    pw[0] = 1;\n    for(int i = 1; i <= n; i++){\n        pw[i] = pw[i - 1] * BASE;\n        hs[i] = hs[i - 1] * BASE + (unsigned char)s[i - 1];   // 前缀下标从 1 开始\n    }\n}\nunsigned long long get_hash(int l, int r){      // 子串 s[l..r]（下标从 1 开始）的哈希\n    return hs[r] - hs[l - 1] * pw[r - l + 1];\n}",
    "code": "// 读入字符串 s 和 m 次询问 (l, r)，输出子串 s[l..r] 的哈希值（下标从 1 开始）\nstring s;\nint m;\ncin >> s >> m;\nhash_build(s);\nwhile(m--){\n    int l, r;\n    cin >> l >> r;\n    cout << get_hash(l, r) << endl;\n}"
  },
  {
    "name": "KMP",
    "category": "字符串",
    "course": "基础课",
    "hint": "KMP：先求 next 数组，再线性扫描文本，求模式串所有匹配位置（可重叠）",
    "pre": "// KMP：返回模式串 p 在文本 s 中所有出现位置（0 开始的下标，可重叠）\nvector<int> kmp_find(const string& s, const string& p){\n    int n = (int)s.size(), m = (int)p.size();\n    if(m == 0 || m > n) return {};\n    vector<int> ne(m, 0);                    // ne[i]：p[0..i] 的最长相等真前后缀长度\n    for(int i = 1, j = 0; i < m; i++){\n        while(j > 0 && p[i] != p[j]) j = ne[j - 1];\n        if(p[i] == p[j]) j++;\n        ne[i] = j;\n    }\n    vector<int> pos;\n    for(int i = 0, j = 0; i < n; i++){\n        while(j > 0 && s[i] != p[j]) j = ne[j - 1];\n        if(s[i] == p[j]) j++;\n        if(j == m){                          // 匹配成功\n            pos.push_back(i - m + 1);        // 起点下标\n            j = ne[j - 1];                   // 回退，继续找下一个（可重叠）\n        }\n    }\n    return pos;\n}",
    "code": "// 读入文本 s 和模式串 p，输出 p 在 s 中每次出现的起始下标（0 开始），没有则输出 -1\nstring s, p;\ncin >> s >> p;\nvector<int> pos = kmp_find(s, p);\nif(pos.empty()){\n    cout << -1 << endl;\n} else {\n    for(int i = 0; i < (int)pos.size(); i++)\n        cout << pos[i] << (i + 1 == (int)pos.size() ? '\\n' : ' ');\n}"
  },
  {
    "name": "Manacher 最长回文子串",
    "category": "字符串",
    "course": "提高课",
    "hint": "插入分隔符统一奇偶长度，线性求每个中心的回文半径，最长回文子串长度 = max(d[i] - 1)",
    "code": "// Manacher：读入字符串 s（不含空格），输出最长回文子串的长度，O(n)\nstring s;\ncin >> s;\nstring t = \"^#\";                           // 插入分隔符统一奇偶长度，两端放不同哨兵防越界\nfor(char ch : s){ t += ch; t += '#'; }\nt += '$';\nint m = t.size();\nvector<int> d(m, 0);                       // d[i]：以 t[i] 为中心的回文半径（不含中心）\nint l = 0, r = 0;                          // 当前右端点最靠右的回文区间 [l, r]\nint ans = 0;\nfor(int i = 1; i < m - 1; i++){\n    d[i] = (i <= r) ? min(d[l + r - i], r - i + 1) : 1;   // 镜像回文半径，不能超过右边界\n    while(t[i - d[i]] == t[i + d[i]]) d[i]++;             // 在已确定半径外继续扩展\n    if(i + d[i] - 1 > r){ l = i - d[i] + 1; r = i + d[i] - 1; }\n    ans = max(ans, d[i] - 1);              // 原串中的回文长度 = 半径 - 1\n}\ncout << ans << endl;\n"
  },
  {
    "name": "AC 自动机（Trie + fail）",
    "category": "字符串",
    "course": "提高课",
    "hint": "多模式串匹配：Trie 上 BFS 求 fail 并补全转移；文本跑一遍后按 BFS 逆序把出现次数累加到 fail 父亲",
    "pre": "struct AhoCorasick {\n    vector<array<int, 26>> nxt;            // Trie 转移（build 后补全为自动机转移）\n    vector<int> fail, cnt, order;          // fail 指针、经过次数、BFS 序\n    AhoCorasick(){\n        nxt.push_back(array<int, 26>{});   // 根节点 0\n        fail.push_back(0);\n        cnt.push_back(0);\n    }\n    int new_node(){\n        nxt.push_back(array<int, 26>{});\n        fail.push_back(0);\n        cnt.push_back(0);\n        return (int)nxt.size() - 1;\n    }\n    int insert(const string& s){\n        int u = 0;\n        for(char ch : s){\n            int c = ch - 'a';\n            if(!nxt[u][c]) nxt[u][c] = new_node();\n            u = nxt[u][c];\n        }\n        return u;                          // 模式串结尾状态\n    }\n    void build(){\n        queue<int> q;\n        order.clear();\n        for(int c = 0; c < 26; c++)\n            if(nxt[0][c]) q.push(nxt[0][c]);       // 根的孩子 fail = 0\n        while(!q.empty()){\n            int u = q.front(); q.pop();\n            order.push_back(u);\n            for(int c = 0; c < 26; c++){\n                int v = nxt[u][c];\n                if(v){\n                    fail[v] = nxt[fail[u]][c];     // 沿 fail 链找最长公共前后缀\n                    q.push(v);\n                } else {\n                    nxt[u][c] = nxt[fail[u]][c];   // 失配时直接走 fail 的转移\n                }\n            }\n        }\n    }\n    void match(const string& s){           // 文本串在自动机上走一遍并统计出现次数\n        int u = 0;\n        for(char ch : s){\n            u = nxt[u][ch - 'a'];\n            cnt[u]++;\n        }\n        for(int i = (int)order.size() - 1; i >= 0; i--){\n            int v = order[i];\n            cnt[fail[v]] += cnt[v];        // 逆 BFS 序：把次数累加到 fail 父亲\n        }\n    }\n};",
    "code": "// AC 自动机（仅小写字母 a-z）：先读模式串个数 n 和 n 个模式串，再读 1 个文本串；\n// 输出每个模式串在文本中出现的次数（可重叠），按输入顺序每行一个\nint n;\ncin >> n;\nAhoCorasick ac;\nvector<int> end(n);\nfor(int i = 0; i < n; i++){\n    string p;\n    cin >> p;\n    end[i] = ac.insert(p);                  // 记录每个模式串的结尾节点\n}\nac.build();\nstring text;\ncin >> text;\nac.match(text);                             // 统计所有状态经过次数并沿 fail 树累加\nfor(int i = 0; i < n; i++) cout << ac.cnt[end[i]] << endl;\n"
  },
  {
    "name": "DFS 连通块",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "邻接表递归求连通块大小；无向图双向建边，有向图只建有向边，网格把格子编号后同样适用",
    "pre": "const int N = 1e5 + 10;\nvector<int> g[N];\nbool vis[N];",
    "code": "int dfs(int u){\n    vis[u] = true;\n    int cnt = 1;                        // 连通块内的结点数\n    for(int v : g[u]){\n        if(!vis[v]) cnt += dfs(v);\n    }\n    return cnt;\n}"
  },
  {
    "name": "拓扑排序",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "Kahn 入队法，O(n+m)；返回是否存在拓扑序，order 存结果",
    "pre": "const int N = 1e5 + 10;\nvector<int> g[N];\nint indeg[N];                           // 读入边 (u, v) 时 ++indeg[v]\nvector<int> order;",
    "code": "bool topo_sort(int n){                  // 有环返回 false；否则 order 为一种拓扑序\n    queue<int> q;\n    order.clear();\n    for(int i = 1; i <= n; i++)\n        if(indeg[i] == 0) q.push(i);\n    while(!q.empty()){\n        int u = q.front();\n        q.pop();\n        order.push_back(u);\n        for(int v : g[u]){\n            if(--indeg[v] == 0) q.push(v);\n        }\n    }\n    return (int)order.size() == n;      // 注意：indeg 已被修改，同一张图只调用一次\n}"
  },
  {
    "name": "Dijkstra 堆优化",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "非负边权单源最短路，O(m log n)；dist 不可达为 INF，图用邻接表 g[u] = {v, w}",
    "pre": "const int N = 1e5 + 10;\nconst long long INF = (1LL << 62);\nvector<pair<int,int>> g[N];             // 有向边 g[u] = {v, w}，无向图要加两条",
    "code": "vector<long long> dijkstra(int s, int n){\n    vector<long long> dist(n + 1, INF);\n    using P = pair<long long,int>;\n    priority_queue<P, vector<P>, greater<P>> pq;\n    dist[s] = 0;\n    pq.push({0, s});\n    while(!pq.empty()){\n        auto [d, u] = pq.top();\n        pq.pop();\n        if(d != dist[u]) continue;      // 过期的旧距离\n        for(auto [v, w] : g[u]){\n            if(dist[v] > d + w){\n                dist[v] = d + w;\n                pq.push({dist[v], v});\n            }\n        }\n    }\n    return dist;\n}"
  },
  {
    "name": "SPFA 最短路与负环",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "队列松弛，可处理负权边；cnt 记录最短路边数，达到 n 说明存在从 s 可达的负环",
    "pre": "const int N = 1e5 + 10;\nconst long long INF = (1LL << 62);\nvector<pair<int,int>> g[N];             // g[u] = {v, w}\nlong long dist[N];\nint cnt[N];                             // cnt[v]：到 v 的当前最短路经过的边数\nbool inq[N];",
    "code": "bool spfa(int s, int n){                // 存在从 s 可达的负环时返回 false\n    fill(dist, dist + n + 1, INF);\n    fill(inq, inq + n + 1, false);\n    fill(cnt, cnt + n + 1, 0);\n    queue<int> q;\n    dist[s] = 0;\n    q.push(s);\n    inq[s] = true;\n    while(!q.empty()){\n        int u = q.front();\n        q.pop();\n        inq[u] = false;\n        for(auto [v, w] : g[u]){\n            if(dist[v] > dist[u] + w){\n                dist[v] = dist[u] + w;\n                cnt[v] = cnt[u] + 1;          // 最短路经过的边数\n                if(cnt[v] >= n) return false; // 经过 >= n 条边，说明有负环\n                if(!inq[v]){\n                    q.push(v);\n                    inq[v] = true;\n                }\n            }\n        }\n    }\n    return true;\n}"
  },
  {
    "name": "Floyd 全源最短路",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "三重循环枚举中转点 k，O(n³)；允许负权边但不能有负环，d[i][j] = INF 表示不可达",
    "pre": "const int N = 310;\nconst long long INF = (1LL << 62);\nlong long d[N][N];                      // 初始 d[i][i] = 0，其余为 INF；读入边取 min",
    "code": "void floyd(int n){\n    for(int k = 1; k <= n; k++)\n        for(int i = 1; i <= n; i++){\n            if(d[i][k] == INF) continue;\n            for(int j = 1; j <= n; j++){\n                if(d[k][j] == INF) continue;\n                if(d[i][j] > d[i][k] + d[k][j])\n                    d[i][j] = d[i][k] + d[k][j];\n            }\n        }\n    // 负环判定：若存在 i 使得 d[i][i] < 0，则图中有负环\n}"
  },
  {
    "name": "Prim 最小生成树",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "稠密图 O(n²) 朴素 Prim；w[u][v] 存边权，不可达为 INF，不连通返回 -1",
    "pre": "const int N = 510;\nconst long long INF = (1LL << 62);\nlong long w[N][N];                      // 无向图邻接矩阵，初始化为 INF",
    "code": "long long prim(int n){                  // 图不连通返回 -1\n    vector<long long> dist(n + 1, INF);\n    vector<bool> used(n + 1, false);\n    long long mst = 0;\n    dist[1] = 0;\n    for(int i = 1; i <= n; i++){\n        int u = 0;\n        for(int v = 1; v <= n; v++)\n            if(!used[v] && (u == 0 || dist[v] < dist[u])) u = v;\n        if(dist[u] == INF) return -1;   // 剩下的点都连不过来\n        used[u] = true;\n        mst += dist[u];\n        for(int v = 1; v <= n; v++)\n            if(!used[v] && w[u][v] < dist[v]) dist[v] = w[u][v];\n    }\n    return mst;\n}"
  },
  {
    "name": "染色法判定二分图",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "DFS 交替染 0/1 色；主程序对每个未染色点调用 colorize(i, 0)，有冲突则不是二分图",
    "pre": "const int N = 1e5 + 10;\nvector<int> g[N];\nint color[N];                           // -1 未染色，0 / 1 两种颜色",
    "code": "bool colorize(int u, int c){            // 把 u 染成 c 色，冲突返回 false\n    color[u] = c;\n    for(int v : g[u]){\n        if(color[v] == -1){\n            if(!colorize(v, c ^ 1)) return false;\n        }else if(color[v] == c){\n            return false;               // 相邻同色（自环也会在这里被抓到）\n        }\n    }\n    return true;\n}"
  },
  {
    "name": "匈牙利算法最大匹配",
    "category": "搜索与图论",
    "course": "基础课",
    "hint": "二分图最大匹配，O(n1·m)；左部 1..n1，g[u] 存可匹配的右部点，右部也从 1 开始编号",
    "pre": "const int N = 1e5 + 10;\nvector<int> g[N];                       // 左部 u -> 右部 v\nint matchR[N];                          // matchR[v] = 与右部 v 匹配的左部点，0 表示未匹配\nint vis[N], stamp;                      // 时间戳，代替每轮 memset",
    "code": "bool augment(int u){\n    for(int v : g[u]){\n        if(vis[v] == stamp) continue;\n        vis[v] = stamp;\n        if(matchR[v] == 0 || augment(matchR[v])){\n            matchR[v] = u;              // 匹配（必要时把原来的左部点让出来）\n            return true;\n        }\n    }\n    return false;\n}\nint max_matching(int n1){               // 左部结点 1..n1，返回最大匹配数\n    int ans = 0;\n    for(int u = 1; u <= n1; u++){\n        ++stamp;                        // 新一轮增广，右部点重新可用\n        if(augment(u)) ++ans;\n    }\n    return ans;\n}"
  },
  {
    "name": "Tarjan 强连通分量",
    "category": "搜索与图论",
    "course": "提高课",
    "hint": "有向图强连通分量 O(n+m)；主程序对每个未访问点调用 tarjan(i)，scc_size 为各分量大小",
    "pre": "const int N = 1e5 + 10;\nvector<int> g[N];\nint dfn[N], low[N], timer;\nint stk[N], top;\nbool instk[N];\nint scc_id[N], scc_size[N], scc_cnt;",
    "code": "void tarjan(int u){\n    dfn[u] = low[u] = ++timer;\n    stk[++top] = u;\n    instk[u] = true;\n    for(int v : g[u]){\n        if(dfn[v] == 0){\n            tarjan(v);\n            low[u] = min(low[u], low[v]);\n        }else if(instk[v]){\n            low[u] = min(low[u], dfn[v]);\n        }\n    }\n    if(low[u] == dfn[u]){               // u 是所在 SCC 的栈底\n        ++scc_cnt;\n        int v;\n        do{\n            v = stk[top--];\n            instk[v] = false;\n            scc_id[v] = scc_cnt;\n            ++scc_size[scc_cnt];\n        }while(v != u);\n    }\n}"
  },
  {
    "name": "试除法分解质因数",
    "category": "数学知识",
    "course": "基础课",
    "hint": "O(√x) 枚举因子，返回 {质因子, 指数}；x >= 1，x = 1 返回空",
    "code": "vector<pair<int,int>> factorize(int x){ // 返回 {质因子, 指数}，x >= 1\n    vector<pair<int,int>> res;\n    for(int i = 2; (long long)i * i <= x; i++){\n        if(x % i == 0){\n            int e = 0;\n            while(x % i == 0){\n                x /= i;\n                ++e;\n            }\n            res.push_back({i, e});\n        }\n    }\n    if(x > 1) res.push_back({x, 1});    // 剩下的 x 本身是质数\n    return res;\n}"
  },
  {
    "name": "快速幂与乘法逆元",
    "category": "数学知识",
    "course": "基础课",
    "hint": "O(log k) 快速幂；p 为质数且 a % p != 0 时逆元为 a^(p-2) mod p，模数 ≤ 1e9+7 时可直接相乘",
    "code": "long long qpow(long long a, long long k, long long mod){\n    long long res = 1 % mod;\n    a = (a % mod + mod) % mod;          // 支持负底数\n    while(k > 0){\n        if(k & 1) res = res * a % mod;\n        a = a * a % mod;\n        k >>= 1;\n    }\n    return res;\n}\nlong long mod_inv(long long a, long long p){    // p 为质数，且 a % p != 0\n    return qpow(a, p - 2, p);           // 费马小定理\n}"
  },
  {
    "name": "组合数预处理",
    "category": "数学知识",
    "course": "基础课",
    "hint": "阶乘 + 逆元预处理，O(n) 后每次 O(1) 求 C(n, k) mod 1e9+7；要求 n < MOD（n ≤ 1e6），先 init_comb(最大查询的 n)",
    "pre": "const int N = 1e6 + 10;\nconst long long MOD = 1e9 + 7;\nlong long fact[N], inv_fact[N];",
    "code": "long long mod_pow(long long a, long long k){\n    long long res = 1;\n    while(k > 0){\n        if(k & 1) res = res * a % MOD;\n        a = a * a % MOD;\n        k >>= 1;\n    }\n    return res;\n}\nvoid init_comb(int n){                  // n < MOD；预处理 0..n 的阶乘与阶乘逆元\n    fact[0] = 1;\n    for(int i = 1; i <= n; i++) fact[i] = fact[i - 1] * i % MOD;\n    inv_fact[n] = mod_pow(fact[n], MOD - 2);\n    for(int i = n; i >= 1; i--) inv_fact[i - 1] = inv_fact[i] * i % MOD;\n}\nlong long C(int n, int k){\n    if(k < 0 || k > n) return 0;\n    return fact[n] * inv_fact[k] % MOD * inv_fact[n - k] % MOD;\n}"
  },
  {
    "name": "线性筛 + 欧拉函数",
    "category": "数学知识",
    "course": "提高课",
    "hint": "O(n) 同时求质数与欧拉函数；phi[1] = 1，只需调用一次",
    "pre": "const int N = 1e6 + 10;\nint primes[N], cnt;\nint phi[N];\nbool is_composite[N];",
    "code": "void linear_sieve(int n){               // 同时求出 1..n 的质数与 phi[1..n]\n    phi[1] = 1;\n    for(int i = 2; i <= n; i++){\n        if(!is_composite[i]){\n            primes[cnt++] = i;\n            phi[i] = i - 1;\n        }\n        for(int j = 0; j < cnt && (long long)i * primes[j] <= n; j++){\n            int p = primes[j];\n            is_composite[i * p] = true;\n            if(i % p == 0){             // p 是 i 的最小质因子\n                phi[i * p] = phi[i] * p;\n                break;\n            }else{\n                phi[i * p] = phi[i] * (p - 1);\n            }\n        }\n    }\n}"
  },
  {
    "name": "扩展欧几里得",
    "category": "数学知识",
    "course": "提高课",
    "hint": "求 ax + by = gcd(a, b) 的一组整数解，返回 gcd；gcd(a, m) = 1 时可用来求模逆元",
    "code": "long long exgcd(long long a, long long b, long long &x, long long &y){\n    if(b == 0){\n        x = 1;\n        y = 0;\n        return a;\n    }\n    long long x1, y1;\n    long long g = exgcd(b, a % b, x1, y1);\n    x = y1;\n    y = x1 - (a / b) * y1;\n    return g;\n}\n// 求 a 在模 m 下的逆元（要求 gcd(a, m) == 1）：\n// long long x, y; exgcd(a, m, x, y); long long inv = (x % m + m) % m;"
  },
  {
    "name": "高斯消元（浮点）",
    "category": "数学知识",
    "course": "提高课",
    "hint": "列主元 Gauss-Jordan，浮点 EPS 比较；增广矩阵 a[1..n][1..n+1]，返回 0 唯一解 / 1 无穷多解 / 2 无解",
    "pre": "const int N = 110;\nconst double EPS = 1e-9;\ndouble a[N][N];                         // a[i][1..n] 为系数，a[i][n+1] 为常数项",
    "code": "int gauss(int n){                       // 0 唯一解；1 无穷多解；2 无解\n    int r = 1;\n    for(int c = 1; c <= n; c++){\n        int t = r;\n        for(int i = r; i <= n; i++)\n            if(fabs(a[i][c]) > fabs(a[t][c])) t = i;\n        if(fabs(a[t][c]) < EPS) continue;       // 该列没有主元\n        for(int j = c; j <= n + 1; j++) swap(a[t][j], a[r][j]);\n        for(int j = n + 1; j >= c; j--) a[r][j] /= a[r][c];\n        for(int i = 1; i <= n; i++){\n            if(i == r || fabs(a[i][c]) < EPS) continue;\n            for(int j = n + 1; j >= c; j--)\n                a[i][j] -= a[r][j] * a[i][c];\n        }\n        ++r;\n    }\n    if(r <= n){                         // 秩小于 n\n        for(int i = r; i <= n; i++){\n            bool all_zero = true;\n            for(int j = 1; j <= n; j++)\n                if(fabs(a[i][j]) > EPS){ all_zero = false; break; }\n            if(all_zero && fabs(a[i][n + 1]) > EPS) return 2;   // 0 = 非零\n        }\n        return 1;                       // 有效方程不足，无穷多解\n    }\n    return 0;                           // 唯一解：a[i][n+1]\n}"
  },
  {
    "name": "容斥原理计数",
    "category": "数学知识",
    "course": "提高课",
    "hint": "位掩码枚举非空子集，奇数个取加、偶数个取减：1..m 中至少能被一个质数整除的个数；p 需两两互质，k ≤ 20",
    "code": "long long count_divisible(long long m, const vector<long long>& p){\n    // 1..m 中能被 p 里至少一个数整除的个数；p 中元素必须两两互质（通常是互异质数）\n    int k = (int)p.size();\n    long long ans = 0;\n    for(int mask = 1; mask < (1 << k); mask++){\n        long long prod = 1;\n        int bits = 0;\n        for(int i = 0; i < k; i++){\n            if(mask >> i & 1){\n                ++bits;\n                if(prod > m / p[i]){    // 乘积超过 m 就不用再算，同时防止溢出\n                    prod = m + 1;\n                    break;\n                }\n                prod *= p[i];\n            }\n        }\n        if(prod > m) continue;\n        long long cnt = m / prod;\n        if(bits & 1) ans += cnt;\n        else ans -= cnt;\n    }\n    return ans;\n}"
  },
  {
    "name": "Nim 游戏",
    "category": "数学知识",
    "course": "提高课",
    "hint": "各堆石子数异或和为 0 先手必败，否则先手必胜",
    "code": "bool nim_win(const vector<long long>& piles){\n    long long x = 0;\n    for(long long a : piles) x ^= a;\n    return x != 0;                      // 异或和非 0 先手必胜\n}"
  },
  {
    "name": "01 背包（一维倒序）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "每件物品至多选一次；外层枚举物品，内层容量倒序，dp[j] 表示容量不超过 j 时的最大价值",
    "code": "// 01 背包：先读物品数 n、背包容量 V，再读 n 行 w[i] v[i]\nint n, V;\ncin >> n >> V;\nvector<int> w(n + 1), val(n + 1);\nfor(int i = 1; i <= n; i++) cin >> w[i] >> val[i];\n\nvector<long long> dp(V + 1, 0);            // dp[j]：容量不超过 j 时的最大价值\nfor(int i = 1; i <= n; i++)\n    for(int j = V; j >= w[i]; j--)         // 倒序：保证每件物品只用一次\n        dp[j] = max(dp[j], dp[j - w[i]] + val[i]);\n\ncout << dp[V] << endl;\n"
  },
  {
    "name": "多重背包（二进制拆分优化）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "第 i 种物品有 s 件：按 1,2,4,… 拆成若干组后逐组做 01 背包，复杂度 O(V·Σlog s)",
    "code": "// 多重背包：先读物品种数 n、容量 V，再读 n 行 w v s（体积、价值、件数）\nint n, V;\ncin >> n >> V;\nvector<long long> dp(V + 1, 0);\nfor(int i = 0; i < n; i++){\n    int w, v;\n    long long s;\n    cin >> w >> v >> s;\n    for(long long k = 1; s > 0; k <<= 1){   // 二进制拆分：1, 2, 4, ...，最后一份是余数\n        long long take = min(k, s);\n        s -= take;\n        long long ww = w * take, vv = v * take;\n        for(int j = V; j >= ww; j--)        // 拆出的一组按 01 背包倒序处理\n            dp[j] = max(dp[j], dp[j - ww] + vv);\n    }\n}\ncout << dp[V] << endl;\n"
  },
  {
    "name": "分组背包",
    "category": "动态规划",
    "course": "基础课",
    "hint": "每组至多选一件；外层枚举组，容量倒序，再枚举组内选哪一件",
    "code": "// 分组背包：先读组数 n、容量 V；每组先读件数 s，再读 s 行 w v\nint n, V;\ncin >> n >> V;\nvector<long long> dp(V + 1, 0);\nfor(int g = 0; g < n; g++){\n    int s;\n    cin >> s;\n    vector<int> w(s), val(s);\n    for(int i = 0; i < s; i++) cin >> w[i] >> val[i];\n    for(int j = V; j >= 0; j--)            // 容量倒序，保证每组至多选一件\n        for(int i = 0; i < s; i++)\n            if(j >= w[i]) dp[j] = max(dp[j], dp[j - w[i]] + val[i]);\n}\ncout << dp[V] << endl;\n"
  },
  {
    "name": "最长上升子序列（贪心+二分）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "严格上升子序列；tails[k] 存长度为 k+1 的上升子序列的最小结尾，lower_bound 找第一个 >= x 的位置，O(n log n)",
    "code": "// 最长上升子序列（严格递增）：先读 n，再读 n 个整数，输出长度，O(n log n)\nint n;\ncin >> n;\nvector<int> a(n);\nfor(int i = 0; i < n; i++) cin >> a[i];\n\nvector<int> tails;                         // tails[k]：长度为 k+1 的上升子序列的最小结尾\nfor(int x : a){\n    auto it = lower_bound(tails.begin(), tails.end(), x);   // 第一个 >= x 的位置（严格上升）\n    if(it == tails.end()) tails.push_back(x);\n    else *it = x;\n}\ncout << tails.size() << endl;\n"
  },
  {
    "name": "最长公共子序列",
    "category": "动态规划",
    "course": "基础课",
    "hint": "dp[i][j] 表示 a 前 i 个字符与 b 前 j 个字符的最长公共子序列长度；字符相同取左上 +1，否则取上/左的较大值",
    "code": "// 最长公共子序列：读入两个字符串 a、b（不含空格），输出 LCS 长度\nstring a, b;\ncin >> a >> b;\nint n = a.size(), m = b.size();\nvector<vector<int>> dp(n + 1, vector<int>(m + 1, 0));\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++){\n        if(a[i - 1] == b[j - 1]) dp[i][j] = dp[i - 1][j - 1] + 1;\n        else dp[i][j] = max(dp[i - 1][j], dp[i][j - 1]);\n    }\ncout << dp[n][m] << endl;\n"
  },
  {
    "name": "最短编辑距离",
    "category": "动态规划",
    "course": "基础课",
    "hint": "把 a 变成 b 的最少插入/删除/替换次数；dp[i][j] 由左上（替换）、上（删除）、左（插入）三个方向转移",
    "code": "// 最短编辑距离：把字符串 a 变成 b 的最少操作数（插入 / 删除 / 替换各算 1 次）\nstring a, b;\ncin >> a >> b;\nint n = a.size(), m = b.size();\nvector<vector<int>> dp(n + 1, vector<int>(m + 1, 0));\nfor(int i = 0; i <= n; i++) dp[i][0] = i;  // 删光\nfor(int j = 0; j <= m; j++) dp[0][j] = j;  // 全插入\nfor(int i = 1; i <= n; i++)\n    for(int j = 1; j <= m; j++){\n        if(a[i - 1] == b[j - 1]) dp[i][j] = dp[i - 1][j - 1];\n        else dp[i][j] = min({dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]}) + 1;\n        // 三种操作：替换 a[i-1] / 删除 a[i-1] / 在 a 末尾插入 b[j-1]\n    }\ncout << dp[n][m] << endl;\n"
  },
  {
    "name": "区间 DP（石子合并）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "一排石子每次合并相邻两堆，代价为两堆之和；dp[l][r] 枚举最后分割点，前缀和算区间和",
    "code": "// 石子合并（一排）：读入堆数 n 与每堆石子数 a[1..n]，求合并成一堆的最小总代价\nint n;\ncin >> n;\nvector<long long> s(n + 1, 0);             // 前缀和：区间 [l, r] 的石子总数 = s[r] - s[l-1]\nfor(int i = 1; i <= n; i++){\n    long long x;\n    cin >> x;\n    s[i] = s[i - 1] + x;\n}\nconst long long INF = (1LL << 60);\nvector<vector<long long>> dp(n + 2, vector<long long>(n + 2, 0));\nfor(int len = 2; len <= n; len++)          // 区间长度从小到大\n    for(int l = 1; l + len - 1 <= n; l++){\n        int r = l + len - 1;\n        dp[l][r] = INF;\n        for(int k = l; k < r; k++)         // 最后一步合并 [l, k] 与 [k+1, r]\n            dp[l][r] = min(dp[l][r], dp[l][k] + dp[k + 1][r] + s[r] - s[l - 1]);\n    }\ncout << dp[1][n] << endl;                  // n = 1 时为 0\n"
  },
  {
    "name": "状态压缩 DP（最短 Hamilton 路径）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "dp[mask][i] 表示走过点集 mask 且停在 i 的最短路；枚举 mask、末点 i、下一个点 j（n <= 20，边权与答案在 int 范围内）",
    "pre": "const int MAXN = 20;                       // Hamilton 路径：n <= 20\nint dp[1 << MAXN][MAXN];                   // dp[mask][i]：经过的点集 mask、停在 i 的最短路（约 80 MB）\nconst int INF = 0x3f3f3f3f;",
    "code": "// 最短 Hamilton 路径：先读 n（1 <= n <= 20）与 n×n 距离矩阵 w（0 下标），\n// 求从 0 出发、每个点恰好经过一次、最后停在 n-1 的最短路\nint n;\ncin >> n;\nint w[MAXN][MAXN];\nfor(int i = 0; i < n; i++)\n    for(int j = 0; j < n; j++) cin >> w[i][j];\n\nmemset(dp, 0x3f, sizeof(dp));              // 相当于把所有状态初始化为 INF\ndp[1][0] = 0;                              // 起点 0 已访问（mask 第 0 位为 1）\nfor(int mask = 1; mask < (1 << n); mask++)\n    for(int i = 0; i < n; i++){\n        if(!(mask >> i & 1) || dp[mask][i] == INF) continue;\n        for(int j = 0; j < n; j++){\n            if(mask >> j & 1) continue;    // j 已经走过\n            int nmask = mask | (1 << j);\n            dp[nmask][j] = min(dp[nmask][j], dp[mask][i] + w[i][j]);\n        }\n    }\ncout << dp[(1 << n) - 1][n - 1] << endl;\n"
  },
  {
    "name": "树形 DP（没有上司的舞会）",
    "category": "动态规划",
    "course": "基础课",
    "hint": "f[u][0/1] 表示 u 不参加/参加时子树的最大快乐值；选了 u 则子节点都不能选（MAXN 按题目数据范围改）",
    "pre": "const int MAXN = 6010;                     // 人数上限（没有上司的舞会：N <= 6000）\nvector<int> child[MAXN];\nlong long f[MAXN][2];                      // f[u][0]：u 不参加；f[u][1]：u 参加\nint happy[MAXN];\n\nvoid tree_dp(int u){\n    f[u][0] = 0;\n    f[u][1] = happy[u];\n    for(int v : child[u]){\n        tree_dp(v);\n        f[u][0] += max(f[v][0], f[v][1]);  // u 不参加：v 可参加可不参加\n        f[u][1] += f[v][0];                // u 参加：v 不能参加\n    }\n}",
    "code": "// 没有上司的舞会：读入人数 n 和每人的快乐值 happy[1..n]，\n// 再读 n-1 行 l k 表示 k 是 l 的直接上司；输出最大快乐值之和\nint n;\ncin >> n;\nfor(int i = 1; i <= n; i++) cin >> happy[i];\nvector<bool> has_boss(n + 1, false);\nfor(int i = 0; i < n - 1; i++){\n    int l, k;\n    cin >> l >> k;\n    child[k].push_back(l);\n    has_boss[l] = true;\n}\nint root = 1;                              // 没有上司的点就是根\nfor(int i = 1; i <= n; i++)\n    if(!has_boss[i]){ root = i; break; }\ntree_dp(root);\ncout << max(f[root][0], f[root][1]) << endl;\n"
  },
  {
    "name": "二维费用背包",
    "category": "动态规划",
    "course": "提高课",
    "hint": "每件物品同时消耗体积与重量；两维都倒序，dp[j][k] 表示两维上限内的最大价值",
    "code": "// 二维费用背包：先读 n、体积上限 V、重量上限 M，再读 n 行 w1 w2 val\nint n, V, M;\ncin >> n >> V >> M;\nvector<vector<long long>> dp(V + 1, vector<long long>(M + 1, 0));\nfor(int i = 0; i < n; i++){\n    int w1, w2;\n    long long val;\n    cin >> w1 >> w2 >> val;\n    for(int j = V; j >= w1; j--)           // 两维都倒序：每件物品至多一次\n        for(int k = M; k >= w2; k--)\n            dp[j][k] = max(dp[j][k], dp[j - w1][k - w2] + val);\n}\ncout << dp[V][M] << endl;\n"
  },
  {
    "name": "数位 DP（相邻位不同）",
    "category": "动态规划",
    "course": "提高课",
    "hint": "统计 0~n 中相邻两位数字不同的数（不计前导零，0 计入）；记忆化搜索 pos、last、started、tight",
    "pre": "string digs;                               // n 的十进制各位（高位在前）\nlong long memo[20][11][2];                 // pos、上一位数字（10 表示还没开始）、started\nbool vis[20][11][2];\n\nlong long digit_dp(int pos, int last, bool started, bool tight){\n    if(pos == (int)digs.size()) return 1;              // 构造出了一个合法的数（0 也算）\n    if(!tight && vis[pos][last][started]) return memo[pos][last][started];\n    int up = tight ? digs[pos] - '0' : 9;\n    long long ans = 0;\n    for(int d = 0; d <= up; d++){\n        if(!started && d == 0)                          // 仍是前导零\n            ans += digit_dp(pos + 1, 10, false, tight && d == up);\n        else if(!started || d != last)                  // 第一位数字，或与上一位不同\n            ans += digit_dp(pos + 1, d, true, tight && d == up);\n    }\n    if(!tight){ vis[pos][last][started] = true; memo[pos][last][started] = ans; }\n    return ans;\n}",
    "code": "// 数位 DP：读入 n（十进制字符串），统计 0~n 中相邻两位数字不同的数有多少个（0 计入）\nstring n;\ncin >> n;\ndigs = n;\nmemset(vis, 0, sizeof(vis));\ncout << digit_dp(0, 10, false, true) << endl;   // 不含前导零；若不计 0，答案减 1\n"
  },
  {
    "name": "单调队列优化 DP（最大子序和）",
    "category": "动态规划",
    "course": "提高课",
    "hint": "长度不超过 m 的非空连续子段最大和；dp[i] = s[i] - min_{i-m<=j<i} s[j]，单调队列维护窗口内的最小前缀和",
    "code": "// 最大子序和：读入 n、m（m >= 1）和 n 个整数，求长度不超过 m 的非空连续子段的最大和\nint n, m;\ncin >> n >> m;\nvector<long long> s(n + 1, 0);             // 前缀和\nfor(int i = 1; i <= n; i++){\n    long long x;\n    cin >> x;\n    s[i] = s[i - 1] + x;\n}\nvector<int> q(n + 1);                      // 手写单调队列：存下标，s[q[head..tail-1]] 递增\nint head = 0, tail = 0;\nq[tail++] = 0;\nlong long ans = LLONG_MIN;\nfor(int i = 1; i <= n; i++){\n    while(head < tail && q[head] < i - m) head++;           // 去掉窗口 [i-m, i-1] 之外的下标\n    ans = max(ans, s[i] - s[q[head]]);                      // 队首是窗口内最小的前缀和\n    while(head < tail && s[q[tail - 1]] >= s[i]) tail--;    // 保持前缀和单调递增\n    q[tail++] = i;\n}\ncout << ans << endl;\n"
  },
  {
    "name": "斜率优化 DP（任务安排）",
    "category": "动态规划",
    "course": "提高课",
    "hint": "任务安排：费用提前计算后 f[i] = s_t[i]·s_c[i] + S·s_c[n] + min_j{ f[j] - (s_t[i]+S)·s_c[j] }；斜率递减、查询 x 递增，用单调队列维护下凸壳",
    "code": "// 斜率优化 DP（任务安排）：读入任务数 n、开机时间 S，再读 n 行 T[i] C[i]（均为正数）\nint n;\nlong long S;\ncin >> n >> S;\nvector<long long> st(n + 1, 0), sc(n + 1, 0);\nfor(int i = 1; i <= n; i++){\n    long long t, c;\n    cin >> t >> c;\n    st[i] = st[i - 1] + t;\n    sc[i] = sc[i - 1] + c;\n}\nvector<long long> f(n + 1, 0);\nvector<int> q(n + 1);                       // 凸壳：直线 y = -sc[j] * x + f[j]\nint head = 0, tail = 0;\nq[tail++] = 0;                              // 初始直线 j = 0\nauto val = [&](int j, long long x) -> __int128 {\n    return (__int128)(-sc[j]) * x + f[j];\n};\nfor(int i = 1; i <= n; i++){\n    long long x = st[i] + S;\n    while(head + 1 < tail && val(q[head + 1], x) <= val(q[head], x)) head++;   // 查询：x 递增，队首出队\n    int j = q[head];\n    f[i] = f[j] + st[i] * (sc[i] - sc[j]) + S * (sc[n] - sc[j]);               // 费用提前计算\n    // 插入直线 i：若交点 (a,b) >= (b,i)，则 b 永远不优，弹掉\n    while(head + 1 < tail &&\n          (__int128)(f[q[tail - 1]] - f[q[tail - 2]]) * (sc[i] - sc[q[tail - 1]]) >=\n          (__int128)(f[i] - f[q[tail - 1]]) * (sc[q[tail - 1]] - sc[q[tail - 2]])) tail--;\n    q[tail++] = i;\n}\ncout << f[n] << endl;\n"
  },
  {
    "name": "贪心区间选点 / 最大不相交区间",
    "category": "贪心",
    "course": "基础课",
    "hint": "按右端点升序排序，能选就选：每个选中的右端点既是选点方案，也对应最多不相交区间数",
    "code": "// 区间选点 / 最大不相交区间：读入 n 与 n 个闭区间 [l, r]，输出最少选点数（= 最多不相交区间数）\nint n;\ncin >> n;\nvector<pair<int, int>> seg(n);\nfor(int i = 0; i < n; i++) cin >> seg[i].first >> seg[i].second;\nsort(seg.begin(), seg.end(), [](const pair<int, int>& a, const pair<int, int>& b){\n    if(a.second != b.second) return a.second < b.second;   // 按右端点升序\n    return a.first > b.first;\n});\nint ans = 0;\nlong long last = LLONG_MIN;                 // 上一次选的点 / 上一个选中区间的右端点\nfor(auto& p : seg){\n    if(p.first > last){                     // 当前区间没被 last 覆盖，必须新选\n        ans++;\n        last = p.second;                    // 选在右端点，留给后面的空间最多\n    }\n}\ncout << ans << endl;\n"
  },
  {
    "name": "贪心合并果子（Huffman）",
    "category": "贪心",
    "course": "基础课",
    "hint": "每次合并当前最小的两堆，用优先队列维护；总代价 = 各次合并代价之和（Huffman）",
    "code": "// 合并果子（Huffman）：读入 n 与 n 堆果子的数量，每次合并最小的两堆，输出最小总代价\nint n;\ncin >> n;\npriority_queue<long long, vector<long long>, greater<long long>> pq;\nfor(int i = 0; i < n; i++){\n    long long x;\n    cin >> x;\n    pq.push(x);\n}\nlong long ans = 0;\nwhile(pq.size() > 1){\n    long long a = pq.top(); pq.pop();\n    long long b = pq.top(); pq.pop();\n    ans += a + b;                           // 本次合并的代价\n    pq.push(a + b);                         // 合并后的新堆放回堆中\n}\ncout << ans << endl;\n"
  }
]);
