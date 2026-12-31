#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int preSum[50001][26];
int cnt1[26], cnt2[26];
char s[50005];

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    memset(preSum, 0, sizeof(preSum));
    cin >> s;
    int len = strlen(s);
    preSum[1][s[0] - 'a']++;
    for(int i = 2; i <= len; i++){
        for(int j = 0; j < 26; j++){
            preSum[i][j] = preSum[i - 1][j];
        }
        preSum[i][s[i - 1] - 'a']++;
    }
    int q;
    cin >> q;
    int a, b, c, d;
    for(int i = 0; i < q; i++){
        cin >> a >> b >> c >> d;
        for(int j = 0; j < 26; j++){
            cnt1[j] = preSum[b][j] - preSum[a - 1][j];
            cnt2[j] = preSum[d][j] - preSum[c - 1][j];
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
