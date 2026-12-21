#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    // 加速输入输出
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    cin >> n;
    vector<long long> a(n); // 适配a_i的范围（1≤a_i≤1e9）
    for (int i = 0; i < n; ++i) {
        cin >> a[i];
    }

    if (n == 1) { // 特判：只有一个元素时，长度为1
        cout << 1 << endl;
        return 0;
    }

    int max_len = 1;
    int current_len = 1;
    for (int i = 1; i < n; ++i) {
        if (a[i] == a[i-1] + 1) {
            current_len++;
            max_len = max(max_len, current_len);
        } else {
            current_len = 1;
        }
    }

    cout << max_len << endl;
    return 0;
}
