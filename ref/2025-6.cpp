#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
char b[40];
int one_pos[40];

unsigned long long get_val(int l, int r){
    unsigned long long res = 0;
    for (int i = l; i <= r; i++){
        res = res * 2 + (b[i] - '0');
    }
    return res;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T;
    cin >> T;
    while (T--){
        unsigned int x;
        cin >> x;
        unsigned long long ans = x;
        if (x <= 1){
            cout << ans << endl;
            continue;
        }
        int len = 0;
        int cnt = 0;
        unsigned int t = x;
        while (t > 0){
            if (t % 2){
                b[len++] = '1';
            }
            else{
                b[len++] = '0';
            }
            t /= 2;
        }
        for (int i = 0; i < len / 2; i++){
            swap(b[i], b[len - 1 - i]);
        }
        for (int i = 0; i < len; i++){
            if (b[i] == '1'){
                one_pos[cnt++] = i;
            }
        }
        if (cnt == 0){
            cout << ans << endl;
            continue;
        }
        if (cnt % 2 == 1){
            int mid = one_pos[cnt / 2];
            ans += get_val(0, mid - 1);
            ans += get_val(mid, mid);
            ans += get_val(mid + 1, len - 1);
        }
        else{
            int lp = one_pos[cnt / 2 - 1];
            int rp = one_pos[cnt / 2];
            ans += get_val(0, lp);
            ans += get_val(lp + 1, rp - 1);
            ans += get_val(rp, len - 1);
        }
        cout << ans << endl;
    }
    return 0;
}
