#include <bits/stdc++.h>
using namespace std;

typedef long long ll;
const int MAXN = 35;
const int MAXM = 35;
const int MAXS = 1230;
struct Node {
    int x, y, step;
    char g[MAXN][MAXM];
} q[MAXS];
int vis[MAXN][MAXM];
int n, m, sx, sy, ex, ey;
int dx[4] = {-1, 1, 0, 0};
int dy[4] = {0, 0, -1, 1};

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    cin >> n >> m;
    for (int i = 0; i < n; i++){
        cin >> q[1].g[i];
    }
    cin >> sx >> sy >> ex >> ey;
    sx--;
    sy--;
    ex--;
    ey--;
    int head = 1;
    int tail = 1;
    q[1].x = sx;
    q[1].y = sy;
    q[1].step = 0;
    vis[sx][sy] = 1;
    while (head <= tail){
        int cx = q[head].x;
        int cy = q[head].y;
        for (int d = 0; d < 4; d++){
            int x = cx;
            int y = cy;
            while (true){
                int nx = x + dx[d];
                int ny = y + dy[d];
                if (nx < 0 || nx >= n || ny < 0 || ny >= m || q[head].g[nx][ny] == '#'){
                    break;
                }
                x = nx;
                y = ny;
            }
            if (x == ex && y == ey){
                cout << q[head].step + 1 << endl;
                return 0;
            }
            if (!vis[x][y] && q[head].g[x][y] == '.'){
                tail++;
                for (int i = 0; i < n; i++){
                    for (int j = 0; j < m; j++){
                        q[tail].g[i][j] = q[head].g[i][j];
                    }
                    q[tail].g[i][m] = '\0';
                }
                q[tail].g[cx][cy] = '#';
                q[tail].x = x;
                q[tail].y = y;
                q[tail].step = q[head].step + 1;
                vis[x][y] = 1;
            }
        }
        head++;
    }
    cout << -1 << endl;
    return 0;
}
