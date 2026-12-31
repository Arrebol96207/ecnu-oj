#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int a[25][25];
int col[25];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m, num, k, i, j, x, y, top, bot, l, r, sum;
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
    ans = 0;
    for (top = 1; top <= n; top++){
        for (j = 1; j <= m; j++){
            col[j] = 0;
        }
        for (bot = top; bot <= n; bot++){
            for (j = 1; j <= m; j++){
                col[j] += a[bot][j];
            }
            l = 1;
            r = 1;
            sum = 0;
            for (l = 1; l <= m; l++){
                while (r <= m && sum < k){
                    sum += col[r];
                    r++;
                }
                if (sum >= k){
                    ans += m - r + 2;
                }
                sum -= col[l];
            }
        }
    }
    cout << ans << endl;
    return 0;
}
