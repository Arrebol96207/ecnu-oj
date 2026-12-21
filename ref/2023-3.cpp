// 2023-3 数字排序：按精确的十进制数值排序，保留原始写法。
#include <algorithm>
#include <iostream>
#include <string>
#include <tuple>
#include <utility>
#include <vector>
using namespace std;

struct Decimal {
    string original;
    bool negative;
    tuple<size_t, string, string> magnitude;
};

bool compare(const Decimal& a, const Decimal& b) {
    if (a.negative != b.negative) return a.negative;
    const Decimal& left = a.negative ? b : a;
    const Decimal& right = a.negative ? a : b;
    return left.magnitude < right.magnitude;
}

Decimal parse_decimal(string text) {
    size_t start = text.front() == '-' ? 1 : 0;
    size_t point = text.find('.', start);
    string integer = text.substr(start, point == string::npos ? string::npos : point - start);
    string fractional = point == string::npos ? "" : text.substr(point + 1);
    integer.erase(0, integer.find_first_not_of('0'));
    while (!fractional.empty() && fractional.back() == '0') {
        fractional.pop_back();
    }
    bool negative = start == 1 && (!integer.empty() || !fractional.empty());
    size_t digits = integer.size();
    return {move(text), negative, {digits, move(integer), move(fractional)}};
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    cin >> n;
    vector<Decimal> values;
    values.reserve(n);
    for (int i = 0; i < n; ++i) {
        string text;
        cin >> text;
        values.push_back(parse_decimal(move(text)));
    }

    sort(values.begin(), values.end(), compare);
    for (const Decimal& value : values) {
        cout << value.original << '\n';
    }
    return 0;
}
