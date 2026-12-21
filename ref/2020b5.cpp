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

void solve(){
    int x,i,j;
    std::cin>>x>>i>>j;
    std::vector<int> v(32);
    int count = 0;
    while(x > 0){
        v[count++] = x % 2;
        x /= 2;
    }
    std::swap(v[i], v[j]);
    int result = 0;
    for(int i=31; i>=0; i--){
        result = result*2+v[i];
    }
    std::cout<<result<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    solve();
    return 0;
}
