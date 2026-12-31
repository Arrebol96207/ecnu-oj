#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
char s[35];

bool is_pal(int l, int r){
    int len = r - l + 1;
    for (int i = 0; i < len / 2; i++){
        if (s[l + i] != s[r - i]){
            return false;
        }
    }
    return true;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T;
    cin >> T;
    while (T--){
        unsigned int x;
        cin >> x;
        for (int i = 0; i < 32; i++){
            if ((x >> (31 - i)) & 1){
                s[i] = '1';
            }
            else{
                s[i] = '0';
            }
        }
        if (!is_pal(0, 31)){
            cout << 0 << endl;
            continue;
        }
        int ans = 1;
        int len = 32;
        while (len / 2 >= 2){
            len /= 2;
            if (is_pal(0, len - 1)){
                ans++;
            }
            else{
                break;
            }
        }
        cout << ans << endl;
    }
    return 0;
}
