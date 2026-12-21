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
int n,m,k;
int a[1001];
bool cover[1001];

void solve(){
    memset(cover, 0, sizeof(cover));
    for(int i=0; i<m; i++){
        std::cin>>a[i];
        for(int j=std::max(a[i]-k, 1); j<=std::min(n, a[i]+k); j++){
            cover[j] = true;
        }
    }
    int result = 0;
    if(k==0){
        for(int i=1; i<=n; i++){
            if(!cover[i]){
                ++result;
            }
        }
        std::cout<<result<<"\n";
        return;
    }
    for(int i=1; i<=n; ){
        if(!cover[i]){
            int j=i;
            for(; j<=n && !cover[j]; j++);
            int dist = j-i;
            if(dist%(2*k+1)==0){
                result += dist/(2*k+1);
            } else {
                result += dist/(2*k+1)+1;
            }
            i=j;
        } else {
            ++i;
        }
    }
    std::cout<<result<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    while(std::cin>>n>>m>>k){
        solve();
    }
    return 0;
}
