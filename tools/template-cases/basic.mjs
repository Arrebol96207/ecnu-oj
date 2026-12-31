// tools/template-cases/basic.mjs —— 「模板速查 · 基础模板」19 个模板的可编译用例。
// 每项 code 都是完整 C++17 程序（统一开头 + 模板 pre + main 内模板 code + 额外边界自检），
// expect 为独立推导的期望输出行；由临时校验脚本用 g++ -std=c++17 -O2 -Wall -Wextra 编译运行。
export default [
  {
    "name": "快速排序",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 快速排序：分治，平均 O(n log n)，最坏 O(n^2)\nvoid quick_sort(vector<int>& a, int l, int r){\n    if(l >= r) return;\n    int i = l - 1, j = r + 1, x = a[(l + r) / 2];   // 基准取中间\n    while(i < j){\n        do i++; while(a[i] < x);\n        do j--; while(a[j] > x);\n        if(i < j) swap(a[i], a[j]);\n    }\n    quick_sort(a, l, j);\n    quick_sort(a, j + 1, r);\n}\n\nint main(){\n    // 读入 n 个数并升序排序\n    int n;\n    cin >> n;\n    vector<int> a(n);\n    for(int i = 0; i < n; i++) cin >> a[i];\n    quick_sort(a, 0, n - 1);\n    for(int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? '\\n' : ' ');\n    auto print_vec = [](const vector<int>& v){\n        for(int i = 0; i < (int)v.size(); i++) cout << v[i] << (i + 1 == (int)v.size() ? '\\n' : ' ');\n        if(v.empty()) cout << \"empty\" << endl;\n    };\n    vector<int> b{2, 1};\n    quick_sort(b, 0, 1);\n    print_vec(b);\n    vector<int> c;\n    quick_sort(c, 0, (int)c.size() - 1);\n    print_vec(c);\n    vector<int> d(5, 7);\n    quick_sort(d, 0, 4);\n    print_vec(d);\n    vector<int> e{3, 1, 2};\n    quick_sort(e, 0, 2);\n    print_vec(e);\n    return 0;\n}\n",
    "input": "8\n5 -1 3 3 0 -1 9 2\n",
    "expect": [
      "-1 -1 0 2 3 3 5 9",
      "1 2",
      "empty",
      "7 7 7 7 7",
      "1 2 3"
    ]
  },
  {
    "name": "归并排序",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 归并排序：分治 + 临时数组，稳定，O(n log n)\nvector<int> merge_tmp;\nvoid merge_sort(vector<int>& a, int l, int r){\n    if(l >= r) return;\n    int mid = l + (r - l) / 2;\n    merge_sort(a, l, mid);\n    merge_sort(a, mid + 1, r);\n    int i = l, j = mid + 1, k = 0;\n    while(i <= mid && j <= r)\n        merge_tmp[k++] = a[i] <= a[j] ? a[i++] : a[j++];   // <= 保证稳定\n    while(i <= mid) merge_tmp[k++] = a[i++];\n    while(j <= r) merge_tmp[k++] = a[j++];\n    for(int t = 0; t < k; t++) a[l + t] = merge_tmp[t];\n}\n\nint main(){\n    // 读入 n 个数并升序排序\n    int n;\n    cin >> n;\n    vector<int> a(n);\n    for(int i = 0; i < n; i++) cin >> a[i];\n    merge_tmp.assign(n, 0);             // 临时数组和 a 一样大\n    merge_sort(a, 0, n - 1);\n    for(int i = 0; i < n; i++) cout << a[i] << (i + 1 == n ? '\\n' : ' ');\n    auto print_vec = [](const vector<int>& v){\n        for(int i = 0; i < (int)v.size(); i++) cout << v[i] << (i + 1 == (int)v.size() ? '\\n' : ' ');\n        if(v.empty()) cout << \"empty\" << endl;\n    };\n    vector<int> b{1, 2, 3, 4};\n    merge_tmp.assign(b.size(), 0);\n    merge_sort(b, 0, (int)b.size() - 1);\n    print_vec(b);\n    vector<int> c{4, 3, 2, 1};\n    merge_tmp.assign(c.size(), 0);\n    merge_sort(c, 0, (int)c.size() - 1);\n    print_vec(c);\n    vector<int> d;\n    merge_tmp.assign(d.size(), 0);\n    merge_sort(d, 0, (int)d.size() - 1);\n    print_vec(d);\n    vector<int> e{42};\n    merge_tmp.assign(e.size(), 0);\n    merge_sort(e, 0, 0);\n    print_vec(e);\n    return 0;\n}\n",
    "input": "8\n5 -1 3 3 0 -1 9 2\n",
    "expect": [
      "-1 -1 0 2 3 3 5 9",
      "1 2 3 4",
      "1 2 3 4",
      "empty",
      "42"
    ]
  },
  {
    "name": "整数二分（lower/upper）",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 升序数组 a（下标 0..n-1）；返回值在 [0, n] 内，找不到时返回 n\nint lower_bound_idx(const vector<int>& a, int x){   // 第一个 >= x 的位置\n    int l = 0, r = (int)a.size();\n    while(l < r){\n        int mid = l + (r - l) / 2;\n        if(a[mid] >= x) r = mid;\n        else l = mid + 1;\n    }\n    return l;\n}\nint upper_bound_idx(const vector<int>& a, int x){   // 第一个 > x 的位置\n    int l = 0, r = (int)a.size();\n    while(l < r){\n        int mid = l + (r - l) / 2;\n        if(a[mid] > x) r = mid;\n        else l = mid + 1;\n    }\n    return l;\n}\n\nint main(){\n    // 读入 n 个升序整数和 x，输出 x 的首次位置、末次位置的后一位、出现次数\n    int n, x;\n    cin >> n >> x;\n    vector<int> a(n);\n    for(int i = 0; i < n; i++) cin >> a[i];\n    int L = lower_bound_idx(a, x);      // 第一个 >= x 的下标\n    int R = upper_bound_idx(a, x);      // 第一个 > x 的下标\n    cout << L << \" \" << R << \" \" << (R - L) << endl;\n    vector<int> b{1, 2, 2, 4};\n    cout << lower_bound_idx(b, 0) << \" \" << upper_bound_idx(b, 0) << endl;\n    cout << lower_bound_idx(b, 9) << \" \" << upper_bound_idx(b, 9) << endl;\n    cout << lower_bound_idx(b, 2) << \" \" << upper_bound_idx(b, 2) << endl;\n    vector<int> empty_vec;\n    cout << lower_bound_idx(empty_vec, 3) << \" \" << upper_bound_idx(empty_vec, 3) << endl;\n    return 0;\n}\n",
    "input": "7 3\n1 2 3 3 3 5 8\n",
    "expect": [
      "2 5 3",
      "0 0",
      "4 4",
      "1 3",
      "0 0"
    ]
  },
  {
    "name": "实数二分",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 实数二分：求 x 的平方根（x >= 0）\n// 不用 r - l > eps 判断，固定迭代 100 次，避免浮点精度卡死\ndouble sqrt_bin(double x){\n    double l = 0, r = (x < 1 ? 1 : x);      // 0 <= x < 1 时答案也在 [0, 1] 内\n    for(int i = 0; i < 100; i++){\n        double mid = (l + r) / 2;\n        if(mid * mid >= x) r = mid;         // mid 太大了，答案在 [l, mid]\n        else l = mid;\n    }\n    return (l + r) / 2;\n}\n\nint main(){\n    // 读入非负实数 x，输出它的平方根（保留 6 位小数）\n    double x;\n    cin >> x;\n    cout << fixed << setprecision(6) << sqrt_bin(x) << endl;\n    cout << fixed << setprecision(6);\n    cout << sqrt_bin(0) << endl;\n    cout << sqrt_bin(0.25) << endl;\n    cout << sqrt_bin(1) << endl;\n    cout << sqrt_bin(1e12) << endl;\n    cout << sqrt_bin(1e-12) << endl;\n    return 0;\n}\n",
    "input": "2\n",
    "expect": [
      "1.414214",
      "0.000000",
      "0.500000",
      "1.000000",
      "1000000.000000",
      "0.000001"
    ]
  },
  {
    "name": "高精度加法",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 高精度加法：A、B 是非负整数字符串，返回 A + B\nstring add_big(const string& A, const string& B){\n    vector<int> a, b, c;\n    for(int i = (int)A.size() - 1; i >= 0; i--) a.push_back(A[i] - '0');   // 倒序存，低位在前\n    for(int i = (int)B.size() - 1; i >= 0; i--) b.push_back(B[i] - '0');\n    int t = 0;                                   // 进位\n    for(size_t i = 0; i < a.size() || i < b.size(); i++){\n        if(i < a.size()) t += a[i];\n        if(i < b.size()) t += b[i];\n        c.push_back(t % 10);\n        t /= 10;\n    }\n    if(t) c.push_back(t);                        // 最高位还有进位\n    string res;\n    for(int i = (int)c.size() - 1; i >= 0; i--) res += char('0' + c[i]);\n    int p = 0;                                   // 去掉前导 0（例如 001 + 002）\n    while(p + 1 < (int)res.size() && res[p] == '0') p++;\n    return res.substr(p);\n}\n\nint main(){\n    // 读入两个非负整数字符串（可以超过 long long），输出 A + B\n    string A, B;\n    cin >> A >> B;\n    cout << add_big(A, B) << endl;\n    cout << add_big(\"0\", \"0\") << endl;\n    cout << add_big(\"123\", \"987\") << endl;\n    cout << add_big(\"001\", \"002\") << endl;\n    cout << add_big(\"0\", \"999999999999999999999999\") << endl;\n    cout << add_big(\"99999999999999999999999999999999999999999999999999\", \"1\") << endl;\n    return 0;\n}\n",
    "input": "999999999999999999999999999999 1\n",
    "expect": [
      "1000000000000000000000000000000",
      "0",
      "1110",
      "3",
      "999999999999999999999999",
      "100000000000000000000000000000000000000000000000000"
    ]
  },
  {
    "name": "高精度乘法",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 高精度乘法：A、B 是非负整数字符串，返回 A * B\nstring mul_big(const string& A, const string& B){\n    if(A.empty() || B.empty()) return \"0\";\n    int n = (int)A.size(), m = (int)B.size();\n    vector<int> c(n + m, 0);                     // c[0] 是个位（倒序）\n    for(int i = 0; i < n; i++){\n        int x = A[n - 1 - i] - '0';              // A 的倒数第 i 位\n        for(int j = 0; j < m; j++)\n            c[i + j] += x * (B[m - 1 - j] - '0');   // 第 i+j 位累加\n    }\n    for(int i = 0; i + 1 < n + m; i++){          // 从低位向高位进位\n        c[i + 1] += c[i] / 10;\n        c[i] %= 10;\n    }\n    int hi = n + m - 1;\n    while(hi > 0 && c[hi] == 0) hi--;            // 去掉前导 0\n    string res;\n    for(int i = hi; i >= 0; i--) res += char('0' + c[i]);\n    return res;\n}\n\nint main(){\n    // 读入两个非负整数字符串（可以超过 long long），输出 A * B\n    string A, B;\n    cin >> A >> B;\n    cout << mul_big(A, B) << endl;\n    cout << mul_big(\"0\", \"12345\") << endl;\n    cout << mul_big(\"999\", \"999\") << endl;\n    cout << mul_big(\"10\", \"10\") << endl;\n    cout << mul_big(\"12345678901234567890\", \"98765432109876543210\") << endl;\n    return 0;\n}\n",
    "input": "123456789 987654321\n",
    "expect": [
      "121932631112635269",
      "0",
      "998001",
      "100",
      "1219326311370217952237463801111263526900"
    ]
  },
  {
    "name": "二维前缀和",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\nint main(){\n    // 读入 n 行 m 列的矩阵 a（下标 1..n, 1..m），再读 q 次询问 (x1,y1,x2,y2)\n    int n, m, q;\n    cin >> n >> m >> q;\n    vector<vector<ll>> a(n + 1, vector<ll>(m + 1, 0));\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++) cin >> a[i][j];\n\n    // 构造前缀和：s[i][j] = 左上角 (1,1) 到 (i,j) 的矩阵和\n    vector<vector<ll>> s(n + 1, vector<ll>(m + 1, 0));\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++)\n            s[i][j] = s[i - 1][j] + s[i][j - 1] - s[i - 1][j - 1] + a[i][j];\n\n    while(q--){\n        int x1, y1, x2, y2;\n        cin >> x1 >> y1 >> x2 >> y2;\n        // 子矩阵和 = 大矩形 - 上方 - 左方 + 多减的左上角\n        ll sum = s[x2][y2] - s[x1 - 1][y2] - s[x2][y1 - 1] + s[x1 - 1][y1 - 1];\n        cout << sum << endl;\n    }\n    return 0;\n}\n",
    "input": "3 4 6\n1000000000 -2 3 4\n5 6 -7 8\n9 10 11 -1000000000\n1 1 3 4\n1 1 1 1\n2 2 3 3\n1 2 2 3\n3 4 3 4\n2 1 2 3\n",
    "expect": [
      "47",
      "1000000000",
      "20",
      "0",
      "-1000000000",
      "4"
    ]
  },
  {
    "name": "一维差分",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\nint main(){\n    // 读入 n 个数 a[1..n] 和 m 次操作：把 a[l..r] 每个数都加上 v\n    int n, m;\n    cin >> n >> m;\n    vector<ll> a(n + 2, 0);\n    for(int i = 1; i <= n; i++) cin >> a[i];\n\n    // 差分数组 d[i] = a[i] - a[i-1]\n    vector<ll> d(n + 2, 0);\n    for(int i = 1; i <= n; i++) d[i] = a[i] - a[i - 1];\n\n    while(m--){\n        int l, r;\n        ll v;\n        cin >> l >> r >> v;\n        d[l] += v;                           // 区间加 v，只改两个点\n        d[r + 1] -= v;                       // r+1 可能是 n+1，所以数组开到 n+2\n    }\n\n    // 对差分数组求前缀和，还原操作后的 a\n    ll cur = 0;\n    for(int i = 1; i <= n; i++){\n        cur += d[i];\n        a[i] = cur;\n    }\n    for(int i = 1; i <= n; i++) cout << a[i] << (i == n ? '\\n' : ' ');\n    return 0;\n}\n",
    "input": "5 4\n1 2 3 4 5\n1 5 10\n2 4 -3\n1 1 100\n3 3 0\n",
    "expect": [
      "111 9 10 11 15"
    ]
  },
  {
    "name": "二维差分",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\nint main(){\n    // 读入 n 行 m 列矩阵 a（下标 1..n, 1..m）和 q 次操作：子矩阵 (x1,y1)~(x2,y2) 每个数加 v\n    int n, m, q;\n    cin >> n >> m >> q;\n    vector<vector<ll>> a(n + 2, vector<ll>(m + 2, 0));\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++) cin >> a[i][j];\n\n    // 由原矩阵构造二维差分 d\n    vector<vector<ll>> d(n + 2, vector<ll>(m + 2, 0));\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++)\n            d[i][j] = a[i][j] - a[i - 1][j] - a[i][j - 1] + a[i - 1][j - 1];\n\n    while(q--){\n        int x1, y1, x2, y2;\n        ll v;\n        cin >> x1 >> y1 >> x2 >> y2 >> v;\n        d[x1][y1] += v;                      // 四个角做容斥修改\n        d[x2 + 1][y1] -= v;\n        d[x1][y2 + 1] -= v;\n        d[x2 + 1][y2 + 1] += v;\n    }\n\n    // 对 d 求二维前缀和，还原操作后的矩阵\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++)\n            d[i][j] += d[i - 1][j] + d[i][j - 1] - d[i - 1][j - 1];\n\n    for(int i = 1; i <= n; i++)\n        for(int j = 1; j <= m; j++) cout << d[i][j] << (j == m ? '\\n' : ' ');\n    return 0;\n}\n",
    "input": "3 3 4\n1 2 3\n4 5 6\n7 8 9\n1 1 3 3 5000000000\n2 2 2 2 -5\n1 2 2 3 100\n3 1 3 3 -1\n",
    "expect": [
      "5000000001 5000000102 5000000103",
      "5000000004 5000000100 5000000106",
      "5000000006 5000000007 5000000008"
    ]
  },
  {
    "name": "离散化",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\nint main(){\n    // 读入 n 个数 a[i]（可能很大、重复），离散化为 1..k 的名次\n    int n;\n    cin >> n;\n    vector<int> a(n);\n    for(int i = 0; i < n; i++) cin >> a[i];\n    vector<int> vals = a;                        // 所有出现过的值\n    sort(vals.begin(), vals.end());\n    vals.erase(unique(vals.begin(), vals.end()), vals.end());   // 排序 + 去重\n    vector<int> rk(n);                           // rk[i] = a[i] 离散化后的名次\n    for(int i = 0; i < n; i++)\n        rk[i] = (int)(lower_bound(vals.begin(), vals.end(), a[i]) - vals.begin()) + 1;   // 从 1 开始\n    for(int i = 0; i < n; i++) cout << rk[i] << (i + 1 == n ? '\\n' : ' ');\n    return 0;\n}\n",
    "input": "6\n1000000000 -5 1000000000 42 -5 7\n",
    "expect": [
      "4 1 4 3 1 2"
    ]
  },
  {
    "name": "区间合并",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 合并有交集的区间（端点相接也算相交）；返回合并后的区间，按左端点升序\nvector<pair<int, int>> merge_intervals(vector<pair<int, int>> segs){\n    sort(segs.begin(), segs.end());              // 按左端点升序，相同时按右端点升序\n    vector<pair<int, int>> merged;\n    for(auto [l, r] : segs){\n        if(merged.empty() || merged.back().second < l) merged.push_back({l, r});\n        else merged.back().second = max(merged.back().second, r);\n    }\n    return merged;\n}\n\nint main(){\n    // 读入 n 个区间 [l, r]，输出合并后的区间个数和每个区间\n    int n;\n    cin >> n;\n    vector<pair<int, int>> segs(n);\n    for(int i = 0; i < n; i++) cin >> segs[i].first >> segs[i].second;\n    vector<pair<int, int>> merged = merge_intervals(segs);\n    cout << merged.size() << endl;\n    for(auto [l, r] : merged) cout << l << \" \" << r << endl;\n    auto show = [](const vector<pair<int, int>>& v){\n        cout << v.size();\n        for(auto [l, r] : v) cout << \" | \" << l << \" \" << r;\n        cout << endl;\n    };\n    show(merge_intervals({}));\n    show(merge_intervals({{5, 5}}));\n    show(merge_intervals({{1, 2}, {2, 3}, {3, 4}}));\n    show(merge_intervals({{1, 10}, {2, 3}, {4, 5}}));\n    return 0;\n}\n",
    "input": "8\n1 3\n2 6\n8 10\n15 18\n10 12\n-5 -1\n-3 0\n8 8\n",
    "expect": [
      "4",
      "-5 0",
      "1 6",
      "8 12",
      "15 18",
      "0",
      "1 | 5 5",
      "1 | 1 4",
      "1 | 1 10"
    ]
  },
  {
    "name": "单调队列（滑动窗口最值）",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 单调队列：返回 a 中每个长度为 k 的窗口的最小值（共 n-k+1 个）\nvector<int> window_min(const vector<int>& a, int k){\n    int n = (int)a.size();\n    vector<int> q(n), res;                  // q 里存下标，hh..tt 是当前队列\n    int hh = 0, tt = -1;\n    for(int i = 0; i < n; i++){\n        while(hh <= tt && q[hh] < i - k + 1) hh++;      // 队头滑出窗口\n        while(hh <= tt && a[q[tt]] >= a[i]) tt--;       // 队尾不够小就弹出\n        q[++tt] = i;\n        if(i >= k - 1) res.push_back(a[q[hh]]);         // 队头是当前窗口最小值\n    }\n    return res;\n}\n\nint main(){\n    // 读入 n 和窗口长度 k，再读入 n 个数，输出每个长度为 k 的窗口的最小值\n    int n, k;\n    cin >> n >> k;\n    vector<int> a(n);\n    for(int i = 0; i < n; i++) cin >> a[i];\n    vector<int> mins = window_min(a, k);\n    for(int i = 0; i < (int)mins.size(); i++)\n        cout << mins[i] << (i + 1 == (int)mins.size() ? '\\n' : ' ');\n    auto show = [](const vector<int>& v){\n        if(v.empty()){ cout << \"empty\" << endl; return; }\n        for(int i = 0; i < (int)v.size(); i++) cout << v[i] << (i + 1 == (int)v.size() ? '\\n' : ' ');\n    };\n    show(window_min({5, 1, 2, 3}, 1));\n    show(window_min({1, 2, 3}, 3));\n    show(window_min({2, 2, 2}, 2));\n    show(window_min({1, 2}, 3));\n    show(window_min({4, 2, 2, 1}, 2));\n    return 0;\n}\n",
    "input": "8 3\n1 3 -1 -3 5 3 6 7\n",
    "expect": [
      "-1 -3 -3 -3 3 3",
      "5 1 2 3",
      "1",
      "2 2",
      "empty",
      "2 2 1"
    ]
  },
  {
    "name": "单链表（数组模拟）",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 单链表（数组模拟）：head 是头指针，e[i] 存值，ne[i] 存下一个位置，idx 是下一个可用位置\nconst int LIST_N = 100010;\nint head, e[LIST_N], ne[LIST_N], idx;\nvoid init_list(){ head = -1; idx = 0; }                                   // 空链表\nvoid push_front(int x){ e[idx] = x; ne[idx] = head; head = idx; idx++; }  // 头插\nvoid insert_after(int k, int x){ e[idx] = x; ne[idx] = ne[k]; ne[k] = idx; idx++; }  // 在下标 k 后插 x\nvoid erase_after(int k){ if(ne[k] != -1) ne[k] = ne[ne[k]]; }             // 删除下标 k 的后继\n\nint main(){\n    // 支持 m 次操作：H x 头插；D k 删除第 k 个插入的数（k=0 删除头结点）；I k x 在第 k 个插入的数后插入 x\n    int m;\n    cin >> m;\n    init_list();\n    while(m--){\n        char op;\n        int k, x;\n        cin >> op;\n        if(op == 'H'){\n            cin >> x;\n            push_front(x);\n        } else if(op == 'D'){\n            cin >> k;\n            if(k == 0){ if(head != -1) head = ne[head]; }   // 删除头结点\n            else erase_after(k - 1);                        // 第 k 个插入的数下标是 k-1\n        } else {                                            // op == 'I'\n            cin >> k >> x;\n            insert_after(k - 1, x);\n        }\n    }\n    for(int i = head; i != -1; i = ne[i]) cout << e[i] << (ne[i] == -1 ? '\\n' : ' ');\n    init_list();\n    push_front(1);\n    push_front(2);\n    push_front(3);\n    erase_after(1);\n    insert_after(1, 7);\n    push_front(9);\n    for(int i = head; i != -1; i = ne[i]) cout << e[i] << (ne[i] == -1 ? '\\n' : ' ');\n    return 0;\n}\n",
    "input": "10\nH 9\nI 1 1\nD 1\nD 0\nH 6\nI 3 6\nI 4 5\nI 4 5\nI 3 4\nD 6\n",
    "expect": [
      "6 4 6 5",
      "9 3 2 7"
    ]
  },
  {
    "name": "双链表（数组模拟）",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 双链表（数组模拟）：0 是左哨兵，1 是右哨兵；dl_e[i] 存值，dl_l[i]/dl_r[i] 是左右指针\nconst int DLIST_N = 100010;\nint dl_e[DLIST_N], dl_l[DLIST_N], dl_r[DLIST_N], dl_idx;\nvoid init_dlist(){ dl_r[0] = 1; dl_l[1] = 0; dl_idx = 2; }   // 一开始只有两个哨兵\nvoid insert_right(int k, int x){          // 在下标为 k 的结点右边插入 x\n    dl_e[dl_idx] = x;\n    dl_l[dl_idx] = k;\n    dl_r[dl_idx] = dl_r[k];\n    dl_l[dl_r[k]] = dl_idx;\n    dl_r[k] = dl_idx;\n    dl_idx++;\n}\nvoid erase_node(int k){                   // 删除下标为 k 的结点\n    dl_r[dl_l[k]] = dl_r[k];\n    dl_l[dl_r[k]] = dl_l[k];\n}\n\nint main(){\n    // 支持 m 次操作：L x 最左插入；R x 最右插入；D k 删除第 k 个插入的数；\n    // IL k x 在第 k 个插入的数左边插入 x；IR k x 在第 k 个插入的数右边插入 x\n    int m;\n    cin >> m;\n    init_dlist();\n    while(m--){\n        string op;\n        int k, x;\n        cin >> op;\n        if(op == \"L\"){\n            cin >> x;\n            insert_right(0, x);                    // 左哨兵 0 的右边就是表头\n        } else if(op == \"R\"){\n            cin >> x;\n            insert_right(dl_l[1], x);              // 右哨兵 1 的左边就是表尾\n        } else if(op == \"D\"){\n            cin >> k;\n            erase_node(k + 1);                     // 第 k 个插入的数下标是 k+1（从 2 开始）\n        } else if(op == \"IL\"){\n            cin >> k >> x;\n            insert_right(dl_l[k + 1], x);          // 插在它左边 = 插在它左邻点的右边\n        } else {                                   // op == \"IR\"\n            cin >> k >> x;\n            insert_right(k + 1, x);                // 插在它右边\n        }\n    }\n    for(int i = dl_r[0]; i != 1; i = dl_r[i]) cout << dl_e[i] << (dl_r[i] == 1 ? '\\n' : ' ');\n    init_dlist();\n    insert_right(0, 1);\n    insert_right(dl_r[0], 2);\n    insert_right(dl_l[1], 3);\n    erase_node(dl_l[1]);\n    insert_right(0, 0);\n    for(int i = dl_r[0]; i != 1; i = dl_r[i]) cout << dl_e[i] << (dl_r[i] == 1 ? '\\n' : ' ');\n    return 0;\n}\n",
    "input": "12\nL 3\nR 7\nIR 1 8\nIL 2 10\nD 2\nL 5\nIL 3 4\nIR 1 9\nD 1\nR 6\nIL 4 2\nIR 3 1\n",
    "expect": [
      "5 9 4 8 1 2 10 6",
      "0 1 2"
    ]
  },
  {
    "name": "Trie 字典树",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// Trie 字典树：son[p][c] 是结点 p 沿字符 c 走到的儿子（0 表示没有），cnt[p] 是以 p 结尾的单词数\nconst int TRIE_N = 100010;\nint son[TRIE_N][26], cnt[TRIE_N], trie_idx;   // 根结点是 0，trie_idx 从 0 开始用\nvoid trie_insert(const string& s){\n    int p = 0;\n    for(char ch : s){\n        int c = ch - 'a';\n        if(son[p][c] == 0) son[p][c] = ++trie_idx;\n        p = son[p][c];\n    }\n    cnt[p]++;\n}\nint trie_query(const string& s){\n    int p = 0;\n    for(char ch : s){\n        int c = ch - 'a';\n        if(son[p][c] == 0) return 0;          // 走不下去，说明没有这个单词\n        p = son[p][c];\n    }\n    return cnt[p];                            // 恰好以 p 结尾的单词数\n}\n\nint main(){\n    // 读入 n 次操作：I s 插入单词 s；Q s 询问 s 出现了多少次（只含小写字母）\n    int n;\n    cin >> n;\n    while(n--){\n        char op;\n        string s;\n        cin >> op >> s;\n        if(op == 'I') trie_insert(s);\n        else cout << trie_query(s) << endl;\n    }\n    trie_insert(\"banana\");\n    cout << trie_query(\"banana\") << \" \" << trie_query(\"ban\") << endl;\n    return 0;\n}\n",
    "input": "14\nI apple\nI app\nI apple\nI app\nI app\nQ apple\nQ app\nQ ap\nQ applee\nQ app\nQ apple\nQ a\nI app\nQ app\n",
    "expect": [
      "2",
      "3",
      "0",
      "0",
      "3",
      "2",
      "0",
      "4",
      "1 0"
    ]
  },
  {
    "name": "堆 / 优先队列",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 小根堆（数组模拟，下标从 1 开始）：h[1] 永远是最小值\nconst int HEAP_N = 100010;\nint h[HEAP_N], heap_sz;\nvoid heap_up(int u){                      // 新元素上浮\n    while(u > 1 && h[u] < h[u / 2]){\n        swap(h[u], h[u / 2]);\n        u /= 2;\n    }\n}\nvoid heap_down(int u){                    // 堆顶变大后下沉\n    while(u * 2 <= heap_sz){\n        int t = u * 2;\n        if(t + 1 <= heap_sz && h[t + 1] < h[t]) t++;   // 取左右儿子里较小的\n        if(h[u] <= h[t]) break;\n        swap(h[u], h[t]);\n        u = t;\n    }\n}\nvoid heap_push(int x){ h[++heap_sz] = x; heap_up(heap_sz); }\nint heap_top(){ return h[1]; }\nvoid heap_pop(){\n    if(heap_sz == 0) return;\n    h[1] = h[heap_sz--];                  // 用最后一个元素代替堆顶\n    heap_down(1);\n}\n\nint main(){\n    // 读入 m 次操作：1 x 插入 x；2 输出最小值；3 删除最小值\n    int m;\n    cin >> m;\n    heap_sz = 0;                              // 清空堆\n    while(m--){\n        int op;\n        cin >> op;\n        if(op == 1){\n            int x;\n            cin >> x;\n            heap_push(x);\n        } else if(op == 2){\n            cout << heap_top() << endl;\n        } else {\n            heap_pop();\n        }\n    }\n    heap_sz = 0;\n    for(int x : {7, 3, 9, 3, 1, -4}) heap_push(x);\n    while(heap_sz > 0){\n        cout << heap_top() << (heap_sz == 1 ? '\\n' : ' ');\n        heap_pop();\n    }\n    return 0;\n}\n",
    "input": "10\n1 5\n1 2\n1 8\n2\n3\n2\n1 2\n1 -1\n2\n3\n",
    "expect": [
      "2",
      "5",
      "-1",
      "-4 1 3 3 7 9"
    ]
  },
  {
    "name": "拉链哈希表",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 拉链哈希表：把大整数映射到 HASH_MOD 个桶里，每个桶挂一条单链表存冲突的值\nconst int HASH_MOD = 100003;                  // 取一个较大的质数，冲突更少\nint hash_head[HASH_MOD];                      // 每个桶的链表头（-1 表示空）\nint hash_val[100010], hash_next[100010];      // 链表结点\nint hash_cnt;                                 // 已用的结点数\nvoid hash_init(){\n    memset(hash_head, -1, sizeof(hash_head));\n    hash_cnt = 0;\n}\nvoid hash_insert(int x){\n    int k = (x % HASH_MOD + HASH_MOD) % HASH_MOD;    // 负数也能落到 [0, HASH_MOD)\n    hash_val[hash_cnt] = x;\n    hash_next[hash_cnt] = hash_head[k];\n    hash_head[k] = hash_cnt;\n    hash_cnt++;\n}\nbool hash_find(int x){\n    int k = (x % HASH_MOD + HASH_MOD) % HASH_MOD;\n    for(int i = hash_head[k]; i != -1; i = hash_next[i])\n        if(hash_val[i] == x) return true;\n    return false;\n}\n\nint main(){\n    // 读入 m 次操作：I x 插入 x；Q x 询问 x 是否出现过（出现过输出 Yes，否则 No）\n    int m;\n    cin >> m;\n    hash_init();\n    while(m--){\n        char op;\n        int x;\n        cin >> op >> x;\n        if(op == 'I') hash_insert(x);\n        else cout << (hash_find(x) ? \"Yes\" : \"No\") << endl;\n    }\n    hash_insert(INT_MIN);\n    hash_insert(INT_MAX);\n    cout << hash_find(INT_MIN) << \" \" << hash_find(INT_MAX) << \" \" << hash_find(123456) << endl;\n    return 0;\n}\n",
    "input": "13\nI 10\nI 5\nI 6\nQ 10\nQ 5\nQ 6\nQ 7\nI -7\nI 0\nI 1000000000\nQ -7\nQ 0\nQ -8\n",
    "expect": [
      "Yes",
      "Yes",
      "Yes",
      "No",
      "Yes",
      "Yes",
      "No",
      "1 1 0"
    ]
  },
  {
    "name": "字符串哈希",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// 字符串哈希：把字符串看成 BASE 进制数，用 unsigned long long 自然溢出代替取模\nconst int BASE = 131;                           // 经验值，一般取 131 或 13331\nvector<unsigned long long> hs, pw;              // hs[i] 是前 i 个字符的哈希，pw[i] = BASE^i\nvoid hash_build(const string& s){\n    int n = (int)s.size();\n    hs.assign(n + 1, 0);\n    pw.assign(n + 1, 0);\n    pw[0] = 1;\n    for(int i = 1; i <= n; i++){\n        pw[i] = pw[i - 1] * BASE;\n        hs[i] = hs[i - 1] * BASE + (unsigned char)s[i - 1];   // 前缀下标从 1 开始\n    }\n}\nunsigned long long get_hash(int l, int r){      // 子串 s[l..r]（下标从 1 开始）的哈希\n    return hs[r] - hs[l - 1] * pw[r - l + 1];\n}\n\nint main(){\n    // 读入字符串 s 和 m 次询问 (l, r)，输出子串 s[l..r] 的哈希值（下标从 1 开始）\n    string s;\n    int m;\n    cin >> s >> m;\n    hash_build(s);\n    while(m--){\n        int l, r;\n        cin >> l >> r;\n        cout << get_hash(l, r) << endl;\n    }\n    cout << (get_hash(1, 3) == get_hash(4, 6)) << \" \"\n         << (get_hash(1, 3) == get_hash(2, 4)) << \" \"\n         << (get_hash(1, 1) == get_hash(4, 4)) << endl;\n    return 0;\n}\n",
    "input": "abcabc 4\n1 3\n4 6\n1 6\n2 5\n",
    "expect": [
      "1677554",
      "1677554",
      "3771295726968",
      "222024662",
      "1 0 1"
    ]
  },
  {
    "name": "KMP",
    "code": "#include <bits/stdc++.h>\nusing namespace std;\ntypedef long long ll;\n\n// KMP：返回模式串 p 在文本 s 中所有出现位置（0 开始的下标，可重叠）\nvector<int> kmp_find(const string& s, const string& p){\n    int n = (int)s.size(), m = (int)p.size();\n    if(m == 0 || m > n) return {};\n    vector<int> ne(m, 0);                    // ne[i]：p[0..i] 的最长相等真前后缀长度\n    for(int i = 1, j = 0; i < m; i++){\n        while(j > 0 && p[i] != p[j]) j = ne[j - 1];\n        if(p[i] == p[j]) j++;\n        ne[i] = j;\n    }\n    vector<int> pos;\n    for(int i = 0, j = 0; i < n; i++){\n        while(j > 0 && s[i] != p[j]) j = ne[j - 1];\n        if(s[i] == p[j]) j++;\n        if(j == m){                          // 匹配成功\n            pos.push_back(i - m + 1);        // 起点下标\n            j = ne[j - 1];                   // 回退，继续找下一个（可重叠）\n        }\n    }\n    return pos;\n}\n\nint main(){\n    // 读入文本 s 和模式串 p，输出 p 在 s 中每次出现的起始下标（0 开始），没有则输出 -1\n    string s, p;\n    cin >> s >> p;\n    vector<int> pos = kmp_find(s, p);\n    if(pos.empty()){\n        cout << -1 << endl;\n    } else {\n        for(int i = 0; i < (int)pos.size(); i++)\n            cout << pos[i] << (i + 1 == (int)pos.size() ? '\\n' : ' ');\n    }\n    auto show = [](const vector<int>& v){\n        if(v.empty()){ cout << -1 << endl; return; }\n        for(int i = 0; i < (int)v.size(); i++) cout << v[i] << (i + 1 == (int)v.size() ? '\\n' : ' ');\n    };\n    show(kmp_find(\"aaaaa\", \"aa\"));\n    show(kmp_find(\"abc\", \"abc\"));\n    show(kmp_find(\"abc\", \"abcd\"));\n    show(kmp_find(\"abc\", \"\"));\n    show(kmp_find(\"ababc\", \"abc\"));\n    show(kmp_find(\"aaaa\", \"aaa\"));\n    return 0;\n}\n",
    "input": "abababa aba\n",
    "expect": [
      "0 2 4",
      "0 1 2 3",
      "0",
      "-1",
      "-1",
      "2",
      "0 1"
    ]
  }
];
