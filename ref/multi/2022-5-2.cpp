#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

string th[4] = {"", "M", "MM", "MMM"};
string hu[10] = {"", "C", "CC", "CCC", "CD", "D", "DC", "DCC", "DCCC", "CM"};
string te[10] = {"", "X", "XX", "XXX", "XL", "L", "LX", "LXX", "LXXX", "XC"};
string on[10] = {"", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"};

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int num;
    cin >> num;
    cout << th[num / 1000] << hu[num / 100 % 10] << te[num / 10 % 10] << on[num % 10] << endl;
    return 0;
}
