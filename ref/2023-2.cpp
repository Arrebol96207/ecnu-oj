// 2023-2 数字猜想：奇数 x → 3x+1，偶数 x → x/2，求 x 变为 1 的操作次数。
#include <iostream>
using namespace std;

int main() {
    int x;
    cin >> x;
    int count = 0; // 记录操作次数

    // 循环操作直到 x 变为 1
    while (x != 1) {
        if (x % 2 == 1) { // 奇数：乘 3 加 1
            x = 3 * x + 1;
        } else { // 偶数：除以 2
            x /= 2;
        }
        count++; // 每次操作后计数 +1
    }

    cout << count << endl;
    return 0;
}
