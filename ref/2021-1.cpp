#include <iostream>
#include <string>
#include <vector>
#include <unordered_set>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int t;
    cin >> t;
    while (t--) {
        int n;
        cin >> n;
        vector<int> w(n);
        for (int i = 0; i < n; ++i) {
            cin >> w[i];
        }

        // dp：存储当前能凑出的所有重量（用集合去重）
        unordered_set<int> dp;
        dp.insert(0);  // 初始状态：0重量（不放任何砝码）

        for (int weight : w) {
            unordered_set<int> temp = dp;  // 保存当前状态，避免遍历中修改集合
            for (int s : temp) {
                // 砝码的三种选择：不放（已在temp中）、放右盘（+weight）、放左盘（-weight）
                dp.insert(s + weight);
                dp.insert(s - weight);
            }
        }

        // 处理查询
        int q;
        cin >> q;
        string res;
        while (q--) {
            int target;
            cin >> target;
            // 目标重量需为正，且在dp集合中
            if (target > 0 && dp.count(target)) {
                res += '1';
            } else {
                res += '0';
            }
        }
        cout << res << '\n';
    }
    return 0;
}
