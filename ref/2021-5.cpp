#include <iostream>
#include <algorithm>
using namespace std;

const int MOD = 1000000007;

int main() {
    long long n, S;
    cin >> n >> S;
    long long a1, b;
    cin >> a1 >> b;

    // 初始化
    long long current_sum = 0;
    int min_len = n + 1;  // 最短子序列长度，初始设为一个不可能的值

    // 双指针
    int left = 0;
    long long a_i = a1;

    // 遍历生成序列
    for (int right = 0; right < n; ++right) {
        // 扩展窗口，添加当前元素
        current_sum += a_i;

        // 生成下一个元素
        a_i = (a_i * b) % MOD;

        // 收缩窗口直到满足条件
        while (current_sum >= S) {
            // 更新最短长度
            min_len = min(min_len, right - left + 1);

            // 收缩窗口
            current_sum -= a1;
            a1 = (a1 * b) % MOD;
            ++left;
        }
    }

    if (min_len == n + 1) {
        cout << -1 << endl;  // 没有找到符合条件的子序列
    } else {
        cout << min_len << endl;
    }

    return 0;
}
