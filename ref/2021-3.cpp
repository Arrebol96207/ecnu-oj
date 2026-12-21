#include <iostream>
#include <string>
#include <cstring>
#include <algorithm>
using namespace std;

int main() {
    string s;
    cin >> s;
    int n = s.size();

    // 记录每个ASCII字符最后出现的位置，初始化为-1（表示未出现）
    int last_pos[128];
    memset(last_pos, -1, sizeof(last_pos));

    int left = 0;    // 窗口左边界
    int max_len = 0; // 最长无重复子串长度

    for (int right = 0; right < n; ++right) {
        char c = s[right];
        // 若当前字符已在窗口内出现，移动左边界到该字符最后位置的下一位
        if (last_pos[static_cast<unsigned char>(c)] >= left) {
            left = last_pos[static_cast<unsigned char>(c)] + 1;
        }
        // 更新当前字符的最后出现位置
        last_pos[static_cast<unsigned char>(c)] = right;
        // 更新最长长度
        max_len = max(max_len, right - left + 1);
    }

    cout << max_len << endl;
    return 0;
}
