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
int a[1001];

void solve(){
    int i=0;
    int result = 0;
    while(i<n){
        int j = i+1;
        for(; j<n && a[j]>=a[j-1]; j++);
        result = std::max(result, a[j-1]-a[i]);
        i = j;
    }
    std::cout<<result<<"\n";
}

int main(){
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
    while(std::cin>>n){
        for(int i=0; i<n; i++){
            std::cin>>a[i];
        }
        solve();
    }
    return 0;
}
