#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
int n;
struct Node {
    string name;
    int c[3];
    int type;
    int mx;
} p[1005];

int cv(string s){
    if (s == "10") return 10;
    if (s == "J") return 11;
    if (s == "Q") return 12;
    if (s == "K") return 13;
    if (s == "A") return 14;
    if (s == "2") return 15;
    return stoi(s);
}

bool cmp(Node a, Node b){
    if (a.type != b.type){
        return a.type > b.type;
    }
    if (a.mx != b.mx){
        return a.mx > b.mx;
    }
    for (int i = 1; i < 3; i++){
        if (a.c[i] != b.c[i]){
            return a.c[i] > b.c[i];
        }
    }
    return a.name < b.name;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n;
    for (int i = 0; i < n; i++){
        string c1, c2, c3;
        cin >> p[i].name >> c1 >> c2 >> c3;
        int v[3];
        v[0] = cv(c1);
        v[1] = cv(c2);
        v[2] = cv(c3);
        if (v[0] == v[1] || v[0] == v[2] || v[1] == v[2]){
            p[i].type = 1;
            if (v[0] == v[1]){
                p[i].mx = v[0];
                p[i].c[0] = v[0];
                p[i].c[1] = v[1];
                p[i].c[2] = v[2];
            }
            else if (v[0] == v[2]){
                p[i].mx = v[0];
                p[i].c[0] = v[0];
                p[i].c[1] = v[2];
                p[i].c[2] = v[1];
            }
            else{
                p[i].mx = v[1];
                p[i].c[0] = v[1];
                p[i].c[1] = v[2];
                p[i].c[2] = v[0];
            }
        }
        else{
            p[i].type = 0;
            if (v[0] < v[1]) swap(v[0], v[1]);
            if (v[1] < v[2]) swap(v[1], v[2]);
            if (v[0] < v[1]) swap(v[0], v[1]);
            for (int j = 0; j < 3; j++){
                p[i].c[j] = v[j];
            }
            p[i].mx = v[0];
        }
    }
    for (int i = 0; i < n; i++){
        int best = i;
        for (int j = i + 1; j < n; j++){
            if (cmp(p[j], p[best])){
                best = j;
            }
        }
        swap(p[i], p[best]);
    }
    for (int i = 0; i < n; i++){
        cout << p[i].name << endl;
    }
    return 0;
}
