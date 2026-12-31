#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

char s[50005];
int cnt1[26], cnt2[26];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> s;
    int q;
    cin >> q;
    int a, b, c, d;
    for(int i = 0; i < q; i++){
        cin >> a >> b >> c >> d;
        for(int j = 0; j < 26; j++){
            cnt1[j] = 0;
            cnt2[j] = 0;
        }
        for(int j = a - 1; j < b; j++){
            cnt1[s[j] - 'a']++;
        }
        for(int j = c - 1; j < d; j++){
            cnt2[s[j] - 'a']++;
        }
        bool flag = true;
        for(int j = 0; j < 26; j++){
            if(cnt1[j] != cnt2[j]){
                flag = false;
                break;
            }
        }
        if(flag){
            cout << "DA" << endl;
        } else {
            cout << "NE" << endl;
        }
    }
    return 0;
}
