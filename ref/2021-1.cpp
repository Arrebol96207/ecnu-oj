#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int w[20];
int f[4005];
int g[4005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int t, n, i, j, q, k, sum, x;
    string res;
    cin >> t;
    while (t--){
        cin >> n;
        for (i = 0; i < n; i++){
            cin >> w[i];
        }
        memset(f, 0, sizeof(f));
        f[1500] = 1;
        sum = 0;
        for (i = 0; i < n; i++){
            for (j = 0; j < 4005; j++){
                g[j] = f[j];
            }
            for (k = -sum; k <= sum; k++){
                if (g[k + 1500]){
                    f[k + w[i] + 1500] = 1;
                    f[k - w[i] + 1500] = 1;
                }
            }
            sum += w[i];
        }
        cin >> q;
        res = "";
        while (q--){
            cin >> x;
            if (x > 0 && x <= sum && f[x + 1500]){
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
