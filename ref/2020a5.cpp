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
std::string s;

bool cmp(char c1, char c2){
    return c1 > c2;
}

void solve(){
    std::sort(s.begin(), s.end(), cmp);
    if(s[s.size()-1] != '0'){
        std::cout<<"-1\n";
        return;
    }
    int sum = 0;
    for(int i=0; i<(int)s.size(); i++){
        sum += s[i]-'0';
    }
    if(sum % 3 != 0){
        std::cout<<"-1\n";
        return;
    }
    std::cout<<s<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::cin>>s;
    solve();
    return 0;
}
