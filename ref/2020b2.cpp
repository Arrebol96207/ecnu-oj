#include <iostream>
#include <stdio.h>
#include <cstring>
#include <string>
#include <cmath>
#include <map>
#include <unordered_map>
#include <unordered_set>
#include <set>
#include <stack>
#include <queue>
#include <algorithm>
#include <iomanip>
#include <sstream>
#include <numeric>
#include <vector>
#include <bitset>
#include <climits>
int preSum[50001][26];
int first[26], second[26];

void solve(){
    memset(preSum, 0, sizeof(preSum));
    std::string s;
    std::cin>>s;
    int len = s.length();
    preSum[1][s[0]-'a']++;
    for(int i=2; i<=len; i++){
        for(int j=0; j<26; j++){
            preSum[i][j] = preSum[i-1][j] + (j == (s[i-1]-'a') ? 1 : 0);
        }
    }
    int q;
    std::cin>>q;
    int a,b,c,d;
    for(int i=0; i<q; i++){
        std::cin>>a>>b>>c>>d;
        for(int j=0; j<26; j++){
            first[j] = preSum[b][j] - preSum[a-1][j];
            second[j] = preSum[d][j] - preSum[c-1][j];
        }
        bool flag = true;
        for(int j=0; j<26; j++){
            if(first[j] != second[j]){
                flag = false;
                break;
            }
        }
        std::cout <<(flag ? "DA" : "NE") <<"\n";
    }
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    solve();
    return 0;
}
