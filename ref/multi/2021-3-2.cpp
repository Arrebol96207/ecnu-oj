#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[100010];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j, ans = 0, c;
    cin >> s;
    n = strlen(s);
    for (i = 0; i < n; i++){
        int vis[26] = {0};
        for (j = i; j < n; j++){
            c = s[j] - 'a';
            if (vis[c]){
                break;
            }
            vis[c] = 1;
            ans = max(ans, j - i + 1);
        }
    }
    cout << ans << endl;
    return 0;
}
