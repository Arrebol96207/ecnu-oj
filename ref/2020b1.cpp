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
    int d,n;
    std::cin>>d>>n;
    double maxTime = 0;
    for(int i=1; i<=n; i++){
        int k,v;
        std::cin>>k>>v;
        double t = 1.0*(d-k)/v;
        maxTime = std::max(maxTime, t);
    }
    std::cout<<std::fixed<<std::setprecision(6);
    std::cout<<d/maxTime<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    solve();
    return 0;
}
