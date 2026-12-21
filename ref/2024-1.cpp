// 2024-1 排列删除：单调栈预处理每个位置左侧第一个比它大的下标，查询沿 g 链行走。
#include <iostream>
#include <vector>
#include <stack>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    cin >> n;
    vector<int> p(n + 1); // 1-based 索引
    for (int i = 1; i <= n; ++i) {
        cin >> p[i];
    }

    // 预处理：每个元素的左侧第一个比它大的元素（left_bigger[i]）
    vector<int> left_bigger(n + 1, 0);
    stack<int> st; // 单调栈（维护递减序列）
    for (int i = 1; i <= n; ++i) {
        while (!st.empty() && p[st.top()] <= p[i]) {
            st.pop();
        }
        if (!st.empty()) {
            left_bigger[i] = st.top();
        } else {
            left_bigger[i] = 0; // 没有左侧更大的元素
        }
        st.push(i);
    }

    // 处理查询
    int q;
    cin >> q;
    while (q--) {
        int x, y;
        cin >> x >> y;

        if (x < y) {
            cout << "Yes\n";
            continue;
        }

        // x 不小于 y：检查 y 是否在 x 的左约束链中
        bool ok = false;
        int cur = x;
        while (cur != 0) {
            if (cur == y) {
                ok = true;
                break;
            }
            cur = left_bigger[cur];
        }
        cout << (ok ? "Yes" : "No") << '\n';
    }

    return 0;
}
