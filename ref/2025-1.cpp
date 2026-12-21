#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;
typedef long long ll;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // 步骤1：输入特征并计算总和S
    int n;
    cin >> n;
    vector<ll> a(n);
    ll S = 0;
    for (int i = 0; i < n; ++i) {
        cin >> a[i];
        S += a[i];
    }

    // 步骤2：求score（最大的a_i满足S % a_i == 0）
    ll score = 0;
    for (ll ai : a) {
        if (S % ai == 0) {
            if (ai > score) {
                score = ai;
            }
        }
    }

    // 步骤3：计算Filter = min(max(score,1),7)
    ll Filter;
    if (score < 1) {
        Filter = 1;
    } else if (score <= 7) {
        Filter = score;
    } else {
        Filter = 7;
    }

    // 步骤4：输入矩阵A并计算Filter·A（下三角矩阵）
    int m;
    cin >> m;
    vector<vector<ll>> mat(m, vector<ll>(m));
    for (int i = 0; i < m; ++i) {
        for (int j = 0; j < m; ++j) {
            cin >> mat[i][j];
            mat[i][j] *= Filter; // 每个元素乘以Filter
        }
    }

    // 步骤5：计算下三角矩阵的行列式（主对角线元素的乘积）
    ll det = 1;
    for (int i = 0; i < m; ++i) {
        det *= mat[i][i];
    }

    cout << det << endl;
    return 0;
}
