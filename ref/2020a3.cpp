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
int n,x;
int a[1000001];

void solve(){
    long long result = 0;
    std::unordered_map<int,int> m;
    for(int i=0; i<n; i++){
        m[a[i]]++;
    }
    for(int i=0; i<n; i++){
        int t = a[i]+x;
        result += m[t];
    }
    std::cout<<result<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    std::cin>>n>>x;
    for(int i=0; i<n; i++){
        std::cin>>a[i];
    }
    solve();
    return 0;
}
