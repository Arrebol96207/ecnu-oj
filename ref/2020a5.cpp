#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[110];
int cnt[10];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> s;
    int i, j, sum = 0;
    int len = strlen(s);
    for (i = 0; i < len; i++){
        cnt[s[i] - '0']++;
        sum += s[i] - '0';
    }
    if (cnt[0] == 0 || sum % 3 != 0){
        cout << -1 << endl;
        return 0;
    }
    for (i = 9; i >= 0; i--){
        for (j = 0; j < cnt[i]; j++){
            cout << i;
        }
    }
    cout << endl;
    return 0;
}
