#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[105];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    int ans = 0;
    while(n--){
        cin >> s;
        for(int i = 0; s[i] != '\0'; i++){
            if(s[i] == 'J'){
                ans += 1;
            } else if(s[i] == 'Q'){
                ans += 2;
            } else if(s[i] == 'K'){
                ans += 3;
            } else if(s[i] == 'A'){
                ans += 4;
            }
        }
    }
    cout << ans << endl;
    return 0;
}
