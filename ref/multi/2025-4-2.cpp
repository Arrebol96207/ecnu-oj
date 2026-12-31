#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
int n;
ll a[200005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n;
    for (int i = 1; i <= n; i++){
        cin >> a[i];
        a[i] -= i;
    }
    int ans = 1;
    int cnt = 1;
    for (int i = 2; i <= n; i++){
        if (a[i] == a[i - 1]){
            cnt++;
            if (cnt > ans){
                ans = cnt;
            }
        }
        else{
            cnt = 1;
        }
    }
    cout << ans << endl;
    return 0;
}
