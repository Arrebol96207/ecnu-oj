#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int d, n;
    cin >> d >> n;
    double maxt = 0;
    for(int i = 1; i <= n; i++){
        int k, v;
        cin >> k >> v;
        double t = 1.0 * (d - k) / v;
        if(t > maxt){
            maxt = t;
        }
    }
    cout << fixed << setprecision(6);
    cout << d / maxt << endl;
    return 0;
}
