// 罗马数字（参考实现；数值-符号映射从大到小贪心匹配）
#include <iostream>
#include <vector>
#include <string>
using namespace std;

int main() {
    vector<pair<int, string>> roman_map = {
        {1000, "M"},
        {900, "CM"},
        {500, "D"},
        {400, "CD"},
        {100, "C"},
        {90, "XC"},
        {50, "L"},
        {40, "XL"},
        {10, "X"},
        {9, "IX"},
        {5, "V"},
        {4, "IV"},
        {1, "I"}
    };

    int num;
    cin >> num;

    string result;
    for (auto& [val, sym] : roman_map) {
        while (num >= val) {
            result += sym;
            num -= val;
        }
        if (num == 0) break;
    }

    cout << result << endl;
    return 0;
}
