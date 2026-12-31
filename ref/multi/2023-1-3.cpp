#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

const int MAX_N = 300;
bool isp[MAX_N + 5];
int p[MAX_N + 5], cnt = 0;
ll f[MAX_N + 5][MAX_N + 5];
bool vis[MAX_N + 5][MAX_N + 5];

ll dfs(int s, int k){
    if (s == 0) return 1;
    if (k == 0) return 0;
    if (vis[s][k]) return f[s][k];
    vis[s][k] = true;
    ll ans = dfs(s, k - 1);
    if (s >= p[k]) ans += dfs(s - p[k], k);
    f[s][k] = ans;
    return ans;
}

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
    cout << dfs(n, cnt) << endl;
    return 0;
}
