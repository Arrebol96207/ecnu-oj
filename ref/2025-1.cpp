#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
int n, m;
ll a[1005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n;
    ll sum = 0;
    for (int i = 1; i <= n; i++){
        cin >> a[i];
        sum += a[i];
    }
    ll score = 0;
    for (int i = 1; i <= n; i++){
        if (sum % a[i] == 0){
            if (a[i] > score){
                score = a[i];
            }
        }
    }
    ll filter;
    if (score < 1){
        filter = 1;
    }
    else if (score <= 7){
        filter = score;
    }
    else{
        filter = 7;
    }
    cin >> m;
    ll det = 1;
    for (int i = 1; i <= m; i++){
        for (int j = 1; j <= m; j++){
            ll x;
            cin >> x;
            if (i == j){
                det *= x * filter;
            }
        }
    }
    cout << det << endl;
    return 0;
}
