#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MAX_N = 1000;
bool isp[MAX_N + 5];
ll dp[MAX_N + 5];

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
    dp[0] = 1;
    for (i = 2; i <= n; i++){
        if (isp[i]){
            for (j = i; j <= n; j++){
                dp[j] += dp[j - i];
            }
        }
    }
    cout << dp[n] << endl;
    return 0;
}
