#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

struct Node{
    ll r, h;
};

Node c[1005];
ll dp[1005][1005];

bool cmp(Node a, Node b){
    return a.r > b.r;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, k, i, j;
    cin >> n >> k;
    for (i = 0; i < n; i++){
        cin >> c[i].r >> c[i].h;
    }
    sort(c, c + n, cmp);
    memset(dp, 0, sizeof(dp));
    for (i = 1; i <= n; i++){
        for (j = 1; j <= k; j++){
            if (j == 1){
                dp[i][j] = max(2 * c[i - 1].r * c[i - 1].h + c[i - 1].r * c[i - 1].r, dp[i - 1][j]);
            }
            else{
                dp[i][j] = max(dp[i - 1][j], dp[i - 1][j - 1] + 2 * c[i - 1].r * c[i - 1].h);
            }
        }
    }
    cout << dp[n][k] << endl;
    return 0;
}
