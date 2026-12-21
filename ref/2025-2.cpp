#include <iostream>
#include <vector>
#include <string>
#include <algorithm>
using namespace std;

// 映射牌到数值（3→3, 10→10, J→11, Q→12, K→13, A→14, 2→15）
int card_to_val(const string& c) {
    if (c == "10") return 10;
    if (c == "J") return 11;
    if (c == "Q") return 12;
    if (c == "K") return 13;
    if (c == "A") return 14;
    if (c == "2") return 15;
    return stoi(c); // 3-9
}

// 玩家信息结构体
struct Player {
    string name;
    vector<int> cards; // 处理后的牌（按规则排序）
    int type; // 0:散牌, 1:对子
    int max_val; // 最大牌的数值
};

// 比较两个玩家的优先级（a的优先级高于b则返回true）
bool compare(const Player& a, const Player& b) {
    // 1. 先比牌型（对子 > 散牌）
    if (a.type != b.type) {
        return a.type > b.type;
    }
    // 2. 牌型相同，比最大牌的数值
    if (a.max_val != b.max_val) {
        return a.max_val > b.max_val;
    }
    // 3. 最大牌相同，比剩余牌的大小
    for (int i = 1; i < 3; ++i) {
        if (a.cards[i] != b.cards[i]) {
            return a.cards[i] > b.cards[i];
        }
    }
    // 4. 牌完全相同，比名字字典序（字典序小的优先级高）
    return a.name < b.name;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    cin >> n;
    vector<Player> players(n);

    for (int i = 0; i < n; ++i) {
        string name, c1, c2, c3;
        cin >> name >> c1 >> c2 >> c3;

        // 转换牌为数值
        vector<int> vals = {
            card_to_val(c1),
            card_to_val(c2),
            card_to_val(c3)
        };

        // 判断牌型并排序
        Player p;
        p.name = name;
        if (vals[0] == vals[1] || vals[0] == vals[2] || vals[1] == vals[2]) {
            // 对子：将对子放在前面
            p.type = 1;
            if (vals[0] == vals[1]) {
                p.max_val = vals[0];
                p.cards = {vals[0], vals[1], vals[2]};
            } else if (vals[0] == vals[2]) {
                p.max_val = vals[0];
                p.cards = {vals[0], vals[2], vals[1]};
            } else {
                p.max_val = vals[1];
                p.cards = {vals[1], vals[2], vals[0]};
            }
            // 对子排序后，剩余牌按从大到小排列
            sort(p.cards.begin() + 2, p.cards.end(), greater<int>());
        } else {
            // 散牌：从大到小排序
            p.type = 0;
            sort(vals.begin(), vals.end(), greater<int>());
            p.cards = vals;
            p.max_val = vals[0];
        }

        players[i] = p;
    }

    // 按优先级排序
    sort(players.begin(), players.end(), compare);

    // 输出结果
    for (const auto& p : players) {
        cout << p.name << endl;
    }

    return 0;
}
