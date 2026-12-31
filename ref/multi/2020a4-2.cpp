#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[105];
int val[128];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    val['J'] = 1;
    val['Q'] = 2;
    val['K'] = 3;
    val['A'] = 4;
    int n, ans = 0;
    cin >> n;
    while(n--){
        cin >> s;
        for(int i = 0; s[i] != '\0'; i++){
            ans += val[(unsigned char)s[i]];
        }
    }
    cout << ans << endl;
    return 0;
}
