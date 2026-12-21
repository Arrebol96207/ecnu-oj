// 说明：docx 2021 的「中位数」题解为另一变体（单次询问 |median-s|），
// 此处按题面语义（区间查询 + 排序 + 前缀和 + 中位数绝对差公式，即 docx 2022「Minimum_Sum」做法）实现。
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;
typedef long long ll; // 元素最大1e9，区间最长2000，代价会超int

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // 输入数组长度
    int N;
    cin >> N;
    vector<ll> a(N);
    for (int i = 0; i < N; ++i) {
        cin >> a[i];
    }

    // 处理查询
    int Q;
    cin >> Q;
    while (Q--) {
        int l, r;
        cin >> l >> r;
        l--; r--; // 题目输入是1-based索引，转为0-based适配数组
        int len = r - l + 1; // 区间长度

        // 取出区间元素并排序（中位数与绝对差和只与区间内元素有关）
        vector<ll> sub(a.begin() + l, a.begin() + r + 1);
        sort(sub.begin(), sub.end());

        // 前缀和：prefix[i] = sub[0..i-1] 的和
        vector<ll> prefix(len + 1, 0);
        for (int i = 0; i < len; ++i) {
            prefix[i + 1] = prefix[i] + sub[i];
        }

        // 中位数：区间排序后第 floor(len/2) 位（0-based）
        int mid_pos = len / 2;
        ll median = sub[mid_pos];

        // 中位数绝对差公式：左侧（median*cnt_left - left_sum）+ 右侧（right_sum - median*cnt_right）
        ll left_sum = prefix[mid_pos] - prefix[0];
        ll right_sum = prefix[len] - prefix[mid_pos + 1];
        ll cnt_left = mid_pos;            // 中位数左侧元素个数
        ll cnt_right = len - 1 - mid_pos; // 中位数右侧元素个数
        ll res = (median * cnt_left - left_sum) + (right_sum - median * cnt_right);
        cout << res << '\n';
    }
    return 0;
}
