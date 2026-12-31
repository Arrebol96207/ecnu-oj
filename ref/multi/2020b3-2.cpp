#include <bits/stdc++.h>
using namespace std;

typedef long long ll;

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    string s = to_string(n);
    int cnt = 0;
    while(true){
        int i = 0, j = (int)s.size() - 1;
        bool flag = true;
        while(i < j){
            if(s[i] != s[j]){
                flag = false;
                break;
            }
            i++;
            j--;
        }
        if(flag){
            break;
        }
        string t = s;
        int l = 0, r = (int)t.size() - 1;
        while(l < r){
            char temp = t[l];
            t[l] = t[r];
            t[r] = temp;
            l++;
            r--;
        }
        ll x = stoll(s);
        ll y = stoll(t);
        s = to_string(x + y);
        cnt++;
    }
    cout << cnt << " " << s << endl;
    return 0;
}
