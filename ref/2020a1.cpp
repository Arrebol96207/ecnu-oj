#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, x, first = 0, last = 0, ans;
    while(cin >> n){
        ans = 0;
        for(i = 0; i < n; i++){
            cin >> x;
            if(i == 0){
                first = x;
                last = x;
            } else if(x >= last){
                if(x - first > ans){
                    ans = x - first;
                }
                last = x;
            } else {
                first = x;
                last = x;
            }
        }
        cout << ans << endl;
    }
    return 0;
}
