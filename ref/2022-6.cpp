// 位运算（参考实现；读取两位，不同则异或互换）
#include <iostream>
using namespace std;

int main() {
    int x, i, j;
    cin >> x >> i >> j;
    int biti = (x >> i) & 1;
    int bitj = (x >> j) & 1;
    if (biti == bitj) {
        cout << x;
    } else {
        x = x ^ (1 << i);
        x = x ^ (1 << j);
        cout << x;
    }
    return 0;
}
