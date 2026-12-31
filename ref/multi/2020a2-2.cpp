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
        int i = 1;
        while(i <= n){
            if(!cover[i]){
                int j = i;
                while(j <= n && !cover[j]){
                    j++;
                }
                int dist = j - i;
                ans += (dist + 2 * k) / (2 * k + 1);
                i = j;
            } else {
                i++;
            }
        }
        cout << ans << endl;
    }
    return 0;
}
