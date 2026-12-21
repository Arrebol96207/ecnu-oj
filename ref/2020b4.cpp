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
struct Cylinder{
    long long r,h;
};
Cylinder c[1001];
long long dp[1001][1001];

bool cmp(Cylinder c1, Cylinder c2){
    return c1.r > c2.r;
}

void solve(){
    int n,k;
    std::cin>>n>>k;
    for(int i=0; i<n; i++){
        std::cin>>c[i].r >>c[i].h;
    }
    std::sort(c, c+n, cmp);
    memset(dp,0,sizeof(dp));
    for(int i=1; i<=n; i++){
        for(int j=1; j<=k; j++){
            if(j==1){
                dp[i][j] = std::max(2*c[i-1].r*c[i-1].h+c[i-1].r*c[i-1].r, dp[i-1][j]);
            } else {
                dp[i][j] = std::max(dp[i-1][j], dp[i-1][j-1] + 2*c[i-1].r*c[i-1].h);
            }
        }
    }
    std::cout<<dp[n][k]<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    solve();
    return 0;
}
