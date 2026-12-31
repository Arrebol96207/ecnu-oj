#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int v[13] = {1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1};
string sym[13] = {"M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"};

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int num, i;
    string ans;
    cin >> num;
    for (i = 0; i < 13; i++){
        while (num >= v[i]){
            ans += sym[i];
            num -= v[i];
        }
        if (num == 0) break;
    }
    cout << ans << endl;
    return 0;
}
