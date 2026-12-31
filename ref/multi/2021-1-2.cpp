#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int w[20];
int f[4005];
int n, sum, tot;

void dfs(int k){
    if (k == n){
        f[sum + 1500] = 1;
        return;
    }
    dfs(k + 1);
    sum += w[k];
    dfs(k + 1);
    sum -= w[k];
    sum -= w[k];
    dfs(k + 1);
    sum += w[k];
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int t, i, q, x;
    string res;
    cin >> t;
    while (t--){
        cin >> n;
        tot = 0;
        for (i = 0; i < n; i++){
            cin >> w[i];
            tot += w[i];
        }
        memset(f, 0, sizeof(f));
        sum = 0;
        dfs(0);
        cin >> q;
        res = "";
        while (q--){
            cin >> x;
            if (x > 0 && x <= tot && f[x + 1500]){
                res += '1';
            }
            else{
                res += '0';
            }
        }
        cout << res << endl;
    }
    return 0;
}
