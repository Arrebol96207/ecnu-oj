#include <iostream>
#include <string>
#include <algorithm>
using namespace std;

// 判断字符串s是否是回文
bool is_palindrome(const string& s) {
    int n = s.size();
    for (int i = 0; i < n / 2; ++i) {
        if (s[i] != s[n - 1 - i]) {
            return false;
        }
    }
    return true;
}

// 递归计算回文层级，s是当前待检查的字符串
int get_level(const string& s) {
    int len = s.size();
    // 基础条件：长度不足2，无法拆分
    if (len < 2) return 0;
    // 先判断当前字符串是否是回文（对应当前层级的基础）
    if (!is_palindrome(s)) return 0;
    // 尝试拆分为两段，每段长度至少为2
    if (len % 2 != 0 || len / 2 < 2) {
        return 1; // 无法拆分，当前层级为1
    }
    int half = len / 2;
    string s1 = s.substr(0, half);
    string s2 = s.substr(half);
    // 递归计算子段的层级，当前层级 = 子段层级 + 1
    int sub_level = get_level(s1);
    // 两段的层级必须相同（因为是同一层拆分）
    if (sub_level == 0 || get_level(s2) != sub_level) {
        return 1;
    }
    return sub_level + 1;
}

// 将无符号整数转换为32位二进制字符串
string to_32bit_binary(unsigned int x) {
    string s;
    for (int i = 31; i >= 0; --i) {
        s += (x >> i) & 1 ? '1' : '0';
    }
    return s;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int T;
    cin >> T;
    while (T--) {
        unsigned int x;
        cin >> x;
        string s = to_32bit_binary(x);
        int level = get_level(s);
        // 特判：1层回文以下的情况（即不是1层回文）
        cout << (level >= 1 ? level : 0) << '\n';
    }
    return 0;
}
