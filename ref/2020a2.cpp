#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int n, m, k;
int a[1005];
bool cover[1005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    while(cin >> n >> m >> k){
        memset(cover, 0, sizeof(cover));
        for(int i = 0; i < m; i++){
            cin >> a[i];
            int l = a[i] - k;
            int r = a[i] + k;
            if(l < 1){
                l = 1;
            }
            if(r > n){
                r = n;
            }
            for(int j = l; j <= r; j++){
                cover[j] = true;
            }
        }
        int ans = 0;
        for(int i = 1; i <= n; i++){
            if(!cover[i]){
                ans++;
                int p = i + k;
                if(p > n){
                    p = n;
                }
                int l = p - k;
                int r = p + k;
                if(l < 1){
                    l = 1;
                }
                if(r > n){
                    r = n;
                }
                for(int j = l; j <= r; j++){
                    cover[j] = true;
                }
            }
        }
        cout << ans << endl;
    }
    return 0;
}
