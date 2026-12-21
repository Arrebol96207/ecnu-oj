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
std::map<char, int> m = {{'J',1},{'Q',2},{'K',3},{'A',4}};

void solve(){
    int n;
    std::cin>>n;
    int result = 0;
    while(n-- > 0){
        std::string s;
        std::cin>>s;
        for(int i=0; i<(int)s.size(); i++){
            if(s[i]>='0' && s[i]<='9'){
                // digit cards are worth 0
            } else {
                result += m[s[i]];
            }
        }
    }
    std::cout<<result<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    solve();
    return 0;
}
