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

int get_level(int l, int r){
    int len = r - l + 1;
    if (len < 2){
        return 0;
    }
    if (!is_pal(l, r)){
        return 0;
    }
    if (len % 2 != 0 || len / 2 < 2){
        return 1;
    }
    int half = len / 2;
    int t = get_level(l, l + half - 1);
    if (t == 0 || get_level(l + half, r) != t){
        return 1;
    }
    return t + 1;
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
        int level = get_level(0, 31);
        cout << level << endl;
    }
    return 0;
}
