#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[110];

bool cmp(char a, char b){
    return a > b;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> s;
    int len = strlen(s);
    sort(s, s + len, cmp);
    if(s[len - 1] != '0'){
        cout << -1 << endl;
        return 0;
    }
    int sum = 0;
    for(int i = 0; i < len; i++){
        sum += s[i] - '0';
    }
    if(sum % 3 != 0){
        cout << -1 << endl;
        return 0;
    }
    cout << s << endl;
    return 0;
}
