#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int p[5005], g[5005], st[5005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q, i, top = 0;
    cin >> n;
    for (i = 1; i <= n; i++) cin >> p[i];
    for (i = 1; i <= n; i++){
        while (top > 0 && p[st[top]] <= p[i]) top--;
        if (top > 0) g[i] = st[top];
        else g[i] = 0;
        st[++top] = i;
    }
    cin >> q;
    while (q--){
        int x, y;
        cin >> x >> y;
        if (x < y){
            cout << "Yes\n";
            continue;
        }
        bool ok = false;
        int cur = x;
        while (cur != 0){
            if (cur == y){
                ok = true;
                break;
            }
            cur = g[cur];
        }
        if (ok) cout << "Yes\n";
        else cout << "No\n";
    }
    return 0;
}
