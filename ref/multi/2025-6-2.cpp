#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
int one_pos[40];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int T;
    cin >> T;
    while (T--){
        unsigned long long x;
        cin >> x;
        if (x <= 1){
            cout << x << endl;
            continue;
        }
        unsigned long long v = x;
        int len = 0;
        while (v > 0){
            len++;
            v >>= 1;
        }
        int cnt = 0;
        for (int i = 0; i < len; i++){
            if ((x >> (len - 1 - i)) & 1ULL){
                one_pos[cnt++] = i;
            }
        }
        unsigned long long ans = x;
        if (cnt % 2 == 1){
            int p = one_pos[cnt / 2];
            ans += x >> (len - p);
            ans += (x >> (len - 1 - p)) & 1ULL;
            ans += x & ((1ULL << (len - 1 - p)) - 1);
        }
        else{
            int lp = one_pos[cnt / 2 - 1];
            int rp = one_pos[cnt / 2];
            ans += x >> (len - 1 - lp);
            ans += (x >> (len - rp)) & ((1ULL << (rp - lp - 1)) - 1);
            ans += x & ((1ULL << (len - rp)) - 1);
        }
        cout << ans << endl;
    }
    return 0;
}
