#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int a[1010];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, i, j, ans;
    while(cin >> n){
        for(i = 0; i < n; i++){
            cin >> a[i];
        }
        ans = 0;
        i = 0;
        while(i < n){
            j = i + 1;
            while(j < n && a[j] >= a[j - 1]){
                j++;
            }
            if(a[j - 1] - a[i] > ans){
                ans = a[j - 1] - a[i];
            }
            i = j;
        }
        cout << ans << endl;
    }
    return 0;
}
