#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int a[25][25];
int s[25][25];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m, num, k, i, j, x, y, r1, r2, c1, c2, cnt;
    ll total, ans;
    cin >> n >> m >> num >> k;
    for (i = 0; i < num; i++){
        cin >> x >> y;
        a[x][y] = 1;
    }
    total = (ll)n * (n + 1) / 2 * ((ll)m * (m + 1) / 2);
    if (k == 0){
        cout << total << endl;
        return 0;
    }
    for (i = 1; i <= n; i++){
        for (j = 1; j <= m; j++){
            s[i][j] = s[i - 1][j] + s[i][j - 1] - s[i - 1][j - 1] + a[i][j];
        }
    }
    ans = 0;
    for (r1 = 1; r1 <= n; r1++){
        for (r2 = r1; r2 <= n; r2++){
            for (c1 = 1; c1 <= m; c1++){
                for (c2 = c1; c2 <= m; c2++){
                    cnt = s[r2][c2] - s[r1 - 1][c2] - s[r2][c1 - 1] + s[r1 - 1][c1 - 1];
                    if (cnt >= k){
                        ans++;
                    }
                }
            }
        }
    }
    cout << ans << endl;
    return 0;
}
