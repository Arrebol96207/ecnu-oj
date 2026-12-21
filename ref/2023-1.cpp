// 2023-1 整数分解：把 n 表示为若干素数之和的方案数（顺序不计，可重复使用）。
// 埃氏筛素数 + 完全背包，方案数 long long。
#include <iostream>
#include <vector>
using namespace std;

const int MAX_N = 1000;

// 埃氏筛法求 MAX_N 以内的素数
vector<int> get_primes() {
    vector<bool> is_prime(MAX_N + 1, true);
    is_prime[0] = is_prime[1] = false;
    for (int i = 2; i * i <= MAX_N; ++i) {
        if (is_prime[i]) {
            for (int j = i * i; j <= MAX_N; j += i) {
                is_prime[j] = false;
            }
        }
    }
    vector<int> primes;
    for (int i = 2; i <= MAX_N; ++i) {
        if (is_prime[i]) primes.push_back(i);
    }
    return primes;
}

int main() {
    int n;
    cin >> n;

    vector<int> primes = get_primes();
    vector<long long> dp(n + 1, 0);
    dp[0] = 1; // 初始状态：拆分 0 有 1 种方案（空方案）

    // 完全背包：逐个素数，正序更新 dp
    for (int p : primes) {
        for (int i = p; i <= n; ++i) {
            dp[i] += dp[i - p];
        }
    }

    cout << dp[n] << endl;
    return 0;
}
