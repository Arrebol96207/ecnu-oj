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
int n;

bool f(std::string & s){
    for(int i=0, j=s.length()-1; i<j; i++, j--){
        if(s[i] != s[j]){
            return false;
        }
    }
    return true;
}

void solve(){
    int count = 0;
    std::string s = std::to_string(n);
    while(!f(s)){
        ++count;
        int one = std::stoi(s);
        std::reverse(s.begin(), s.end());
        int another = std::stoi(s);
        int t = one+another;
        s = std::to_string(t);
    }
    std::cout<<count<<" " <<s<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::cin>>n;
    solve();
    return 0;
}
