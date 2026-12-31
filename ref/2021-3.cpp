#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[100010];
int last[130];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, l = 0, ans = 0, c;
    cin >> s;
    n = strlen(s);
    memset(last, -1, sizeof(last));
    for (i = 0; i < n; i++){
        c = (unsigned char)s[i];
        if (last[c] >= l){
            l = last[c] + 1;
        }
        last[c] = i;
        ans = max(ans, i - l + 1);
    }
    cout << ans << endl;
    return 0;
}
