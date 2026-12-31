#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

ll a[1005], b[1005], p[40005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, m, k, i, j, cnt = 0;
    cin >> n >> m >> k;
    for (i = 0; i < n; i++){
        cin >> a[i];
    }
    for (i = 0; i < m; i++){
        cin >> b[i];
    }
    for (i = 0; i < n; i++){
        for (j = 0; j < m; j++){
            p[cnt++] = a[i] * b[j];
        }
    }
    nth_element(p, p + cnt - k, p + cnt);
    cout << p[cnt - k] << endl;
    return 0;
}
