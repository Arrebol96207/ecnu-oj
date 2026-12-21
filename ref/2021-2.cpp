// 说明：原资料提供的「矩形个数」题解代码在 k=1 时恒输出子矩形总数（max_t=(k-1)/sum_h=0），
// 与题意（含 1 数 ≥ k 的子矩形个数）不符，此处按题面语义以二维前缀和枚举全部子矩形重新实现。
// rows,cols ≤ 20 时子矩形总数 ≤ 210*210 = 44100，复杂度充裕。
#include <iostream>
#include <vector>
using namespace std;
typedef long long ll; // 防止数值溢出

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int rows, cols, n_ones, k;
    cin >> rows >> cols >> n_ones >> k;

    // 初始化矩阵（1-based索引）
    vector<vector<int>> mat(rows + 1, vector<int>(cols + 1, 0));
    for (int i = 0; i < n_ones; ++i) {
        int x, y;
        cin >> x >> y;
        mat[x][y] = 1;
    }

    // 1. 计算所有可能的矩形总数
    ll total_rect = (ll)rows * (rows + 1) / 2 * ((ll)cols * (cols + 1) / 2);
    if (k == 0) { // 特殊情况：k=0时所有矩形都满足条件
        cout << total_rect << endl;
        return 0;
    }

    // 2. 二维前缀和：pre[i][j] = mat[1..i][1..j] 中 1 的个数
    vector<vector<int>> pre(rows + 1, vector<int>(cols + 1, 0));
    for (int i = 1; i <= rows; ++i)
        for (int j = 1; j <= cols; ++j)
            pre[i][j] = pre[i - 1][j] + pre[i][j - 1] - pre[i - 1][j - 1] + mat[i][j];

    // 3. 枚举所有子矩形，统计包含 1 的数量 ≥ k 的个数
    ll good_rect = 0;
    for (int r1 = 1; r1 <= rows; ++r1) {
        for (int r2 = r1; r2 <= rows; ++r2) {
            for (int c1 = 1; c1 <= cols; ++c1) {
                for (int c2 = c1; c2 <= cols; ++c2) {
                    int ones = pre[r2][c2] - pre[r1 - 1][c2] - pre[r2][c1 - 1] + pre[r1 - 1][c1 - 1];
                    if (ones >= k) ++good_rect;
                }
            }
        }
    }

    cout << good_rect << endl;
    return 0;
}
