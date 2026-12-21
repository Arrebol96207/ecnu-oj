#include <iostream>
#include <vector>
#include <queue>
using namespace std;

struct State {
    int x, y;          // 当前位置
    vector<string> grid; // 当前网格状态
    int steps;         // 移动次数
};

int main() {
    int n, m;
    cin >> n >> m;
    vector<string> grid(n);
    for (int i = 0; i < n; ++i) {
        cin >> grid[i];
    }
    int sx, sy, ex, ey;
    cin >> sx >> sy >> ex >> ey;
    // 转换为0-based索引
    sx--; sy--; ex--; ey--;

    // 方向数组：上、下、左、右
    int dx[] = {-1, 1, 0, 0};
    int dy[] = {0, 0, -1, 1};

    // 访问标记：记录每个位置是否被访问过
    vector<vector<bool>> visited(n, vector<bool>(m, false));
    queue<State> q;

    // 初始状态：起点位置，初始网格，0步
    q.push({sx, sy, grid, 0});
    visited[sx][sy] = true;

    while (!q.empty()) {
        State curr = q.front();
        q.pop();

        // 尝试四个方向滑动
        for (int dir = 0; dir < 4; ++dir) {
            int x = curr.x;
            int y = curr.y;
            vector<string> new_grid = curr.grid;

            // 沿着方向滑动，直到碰到障碍或边界
            while (true) {
                int nx = x + dx[dir];
                int ny = y + dy[dir];
                // 碰到边界或障碍，停止
                if (nx < 0 || nx >= n || ny < 0 || ny >= m || new_grid[nx][ny] == '#') {
                    break;
                }
                // 继续滑动
                x = nx;
                y = ny;
            }

            // 滑动后的终点是(x, y)
            // 检查是否是终点
            if (x == ex && y == ey) {
                cout << curr.steps + 1 << endl;
                return 0;
            }

            // 若终点未被访问，且是空地
            if (!visited[x][y] && new_grid[x][y] == '.') {
                // 标记起点为障碍（当前状态的起点是curr.x, curr.y）
                new_grid[curr.x][curr.y] = '#';
                visited[x][y] = true;
                q.push({x, y, new_grid, curr.steps + 1});
            }
        }
    }

    // 无法到达终点
    cout << -1 << endl;
    return 0;
}
