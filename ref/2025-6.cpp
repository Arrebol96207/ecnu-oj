#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
using namespace std;

// 将数字x转换为二进制字符串（高位在前）
string to_binary(unsigned int x) {
    if (x == 0) return "0";
    string s;
    while (x > 0) {
        s += (x % 2) ? '1' : '0';
        x /= 2;
    }
    reverse(s.begin(), s.end()); // 反转后高位在前
    return s;
}

// 将二进制子串转换为十进制数（空串返回0）
unsigned long long bin_to_dec(const string& s) {
    if (s.empty()) return 0;
    unsigned long long res = 0;
    for (char c : s) {
        res = res * 2 + (c - '0');
    }
    return res;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int T;
    cin >> T;
    while (T--) {
        unsigned int x;
        cin >> x;
        unsigned long long score = x; // 基础得分

        if (x <= 1) {
            cout << score << '\n';
            continue;
        }

        string bin = to_binary(x);
        int len = bin.size();
        vector<int> one_pos; // 记录所有'1'的位置（索引从0开始，高位到低位）
        for (int i = 0; i < len; ++i) {
            if (bin[i] == '1') {
                one_pos.push_back(i);
            }
        }
        int cnt = one_pos.size();

        if (cnt == 0) { // x=0的情况已处理，这里不会触发
            cout << score << '\n';
            continue;
        }

        string part1, part2, part3;
        if (cnt % 2 == 1) { // cnt为奇数：正中间的1
            int mid_idx = cnt / 2;
            int mid_pos = one_pos[mid_idx]; // 正中间1的位置

            // 部分1：高位到中间1的前一位
            part1 = bin.substr(0, mid_pos);
            // 部分2：正中间的1
            part2 = bin.substr(mid_pos, 1);
            // 部分3：中间1的后一位到低位
            part3 = bin.substr(mid_pos + 1);
        } else { // cnt为偶数：正中间两个1
            int left_idx = (cnt / 2) - 1;
            int right_idx = cnt / 2;
            int left_pos = one_pos[left_idx];  // 左1的位置
            int right_pos = one_pos[right_idx]; // 右1的位置

            // 部分1：高位到左1
            part1 = bin.substr(0, left_pos + 1);
            // 部分2：左1的后一位到右1的前一位
            part2 = bin.substr(left_pos + 1, right_pos - left_pos - 1);
            // 部分3：右1到低位
            part3 = bin.substr(right_pos);
        }

        // 累加三部分的得分
        score += bin_to_dec(part1);
        score += bin_to_dec(part2);
        score += bin_to_dec(part3);

        cout << score << '\n';
    }
    return 0;
}
