#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int k[2005], v[2005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int d, n, i;
    cin >> d >> n;
    for(i = 0; i < n; i++){
        cin >> k[i] >> v[i];
    }
    double maxt = 0;
    for(i = 0; i < n; i++){
        double t = 1.0 * (d - k[i]) / v[i];
        if(t > maxt){
            maxt = t;
        }
    }
    cout << fixed << setprecision(6);
    cout << d / maxt << endl;
    return 0;
}
