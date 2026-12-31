#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MAX_N = 300;
bool isp[MAX_N + 5];
int p[100], cnt = 0;
ll dp[100][MAX_N + 5];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j;
    cin >> n;
    for (i = 2; i <= MAX_N; i++) isp[i] = true;
    for (i = 2; i * i <= MAX_N; i++){
        if (isp[i]){
            for (j = i * i; j <= MAX_N; j += i) isp[j] = false;
        }
    }
    for (i = 2; i <= n; i++){
        if (isp[i]) p[++cnt] = i;
    }
    dp[0][0] = 1;
    for (i = 1; i <= cnt; i++){
        for (j = 0; j <= n; j++){
            dp[i][j] = dp[i - 1][j];
            if (j >= p[i]) dp[i][j] += dp[i][j - p[i]];
        }
    }
    cout << dp[cnt][n] << endl;
    return 0;
}
