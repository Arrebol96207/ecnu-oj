/*
 * AcWing 算法基础课 + 算法提高课题单（静态数据，不含题面/题解/视频）
 * 题号与标题用于生成官方题目链接；所有题目在新标签页打开 AcWing，沿用用户浏览器登录态。
 * 题单整理自 AcWing 官方课程目录与公开题解索引，链接指向 https://www.acwing.com/problem/content/<contentId>/。
 * 本文件可在 Node 中直接 require 做数据与映射测试。
 */
(() => {
  'use strict';

  const CONTENT_OFFSET = 2; // AcWing 题号 → content id：题号 ≥ 13 时 +2（1–12 的背包题不偏移）
  const COURSE_META = Object.freeze({
    basic: Object.freeze({ id: 'basic', name: '算法基础课', courseId: 11, tier: '基础', desc: '系统打底：基础算法、数据结构、搜索图论、数学、DP 与贪心。' }),
    improve: Object.freeze({ id: 'improve', name: '算法提高课', courseId: 16, tier: '提高', desc: '在基础课之后按专题强化：DP、搜索、图论、高级数据结构、数学与基础算法。' })
  });
  const COURSE_ORDER = Object.freeze(["basic", "improve"]);
  const CHAPTERS = Object.freeze({
  "basic": [
    {
      "id": "b1",
      "name": "第一讲 基础算法",
      "sections": [
        {
          "name": "排序（快排 / 归并）",
          "node": "sorting-greedy",
          "ids": [
            785,
            786,
            787,
            788
          ]
        },
        {
          "name": "二分",
          "node": "binary-search",
          "ids": [
            789,
            790
          ]
        },
        {
          "name": "高精度",
          "node": null,
          "ids": [
            791,
            792,
            793,
            794
          ]
        },
        {
          "name": "前缀和与差分",
          "node": "prefix-hash",
          "ids": [
            795,
            796,
            797,
            798
          ]
        },
        {
          "name": "双指针算法",
          "node": "two-pointers",
          "ids": [
            799,
            800,
            2816
          ]
        },
        {
          "name": "位运算",
          "node": "bitwise",
          "ids": [
            801
          ]
        },
        {
          "name": "离散化",
          "node": "prefix-hash",
          "ids": [
            802
          ]
        },
        {
          "name": "区间合并",
          "node": "sorting-greedy",
          "ids": [
            803
          ]
        }
      ]
    },
    {
      "id": "b2",
      "name": "第二讲 数据结构",
      "sections": [
        {
          "name": "链表（单链表 / 双链表）",
          "node": null,
          "ids": [
            826,
            827
          ]
        },
        {
          "name": "栈与队列",
          "node": null,
          "ids": [
            828,
            829,
            3302
          ]
        },
        {
          "name": "单调栈与单调队列",
          "node": "monotonic-stack",
          "ids": [
            830,
            154
          ]
        },
        {
          "name": "KMP 与 Trie",
          "node": "strings",
          "ids": [
            831,
            835,
            143
          ]
        },
        {
          "name": "并查集",
          "node": "graph",
          "ids": [
            836,
            837,
            240
          ]
        },
        {
          "name": "堆",
          "node": "sorting-greedy",
          "ids": [
            838,
            839
          ]
        },
        {
          "name": "哈希表",
          "node": "prefix-hash",
          "ids": [
            840,
            841
          ]
        }
      ]
    },
    {
      "id": "b3",
      "name": "第三讲 搜索与图论",
      "sections": [
        {
          "name": "DFS 与 BFS",
          "node": "search",
          "ids": [
            842,
            843,
            844,
            845
          ]
        },
        {
          "name": "树与图的遍历",
          "node": "graph",
          "ids": [
            846,
            847,
            848
          ]
        },
        {
          "name": "最短路（Dijkstra / Bellman-Ford / SPFA / Floyd）",
          "node": "graph",
          "ids": [
            849,
            850,
            853,
            851,
            852,
            854
          ]
        },
        {
          "name": "最小生成树（Prim / Kruskal）",
          "node": "graph",
          "ids": [
            858,
            859
          ]
        },
        {
          "name": "二分图（染色法 / 匈牙利算法）",
          "node": "graph",
          "ids": [
            860,
            861
          ]
        }
      ]
    },
    {
      "id": "b4",
      "name": "第四讲 数学知识",
      "sections": [
        {
          "name": "质数与约数",
          "node": "number-counting",
          "ids": [
            866,
            867,
            868,
            869,
            870,
            871,
            872
          ]
        },
        {
          "name": "欧拉函数与快速幂",
          "node": "number-counting",
          "ids": [
            873,
            874,
            875,
            876
          ]
        },
        {
          "name": "扩展欧几里得与同余",
          "node": "number-counting",
          "ids": [
            877,
            878,
            204
          ]
        },
        {
          "name": "高斯消元",
          "node": "number-counting",
          "ids": [
            883,
            884
          ]
        },
        {
          "name": "求组合数与容斥原理",
          "node": "number-counting",
          "ids": [
            885,
            886,
            887,
            888,
            889,
            890
          ]
        },
        {
          "name": "博弈论（Nim）",
          "node": "number-counting",
          "ids": [
            891,
            892,
            893,
            894
          ]
        }
      ]
    },
    {
      "id": "b5",
      "name": "第五讲 动态规划",
      "sections": [
        {
          "name": "背包问题（01 / 完全 / 多重 / 分组）",
          "node": "dp",
          "ids": [
            2,
            3,
            4,
            5,
            9
          ]
        },
        {
          "name": "线性 DP",
          "node": "dp",
          "ids": [
            898,
            895,
            896,
            897,
            899,
            902
          ]
        },
        {
          "name": "区间 DP 与计数类 DP",
          "node": "dp",
          "ids": [
            282,
            900,
            338
          ]
        },
        {
          "name": "状态压缩 DP",
          "node": "dp",
          "ids": [
            291
          ]
        },
        {
          "name": "树形 DP 与记忆化搜索",
          "node": "dp",
          "ids": [
            285,
            901
          ]
        }
      ]
    },
    {
      "id": "b6",
      "name": "第六讲 贪心",
      "sections": [
        {
          "name": "区间问题",
          "node": "sorting-greedy",
          "ids": [
            905,
            908,
            906,
            907
          ]
        },
        {
          "name": "Huffman 树与排序不等式",
          "node": "sorting-greedy",
          "ids": [
            148,
            913
          ]
        },
        {
          "name": "绝对值不等式与推公式",
          "node": "sorting-greedy",
          "ids": [
            104,
            125
          ]
        }
      ]
    }
  ],
  "improve": [
    {
      "id": "i1",
      "name": "第一章 动态规划",
      "sections": [
        {
          "name": "数字三角形模型",
          "node": "dp",
          "ids": [
            1015,
            1018,
            1027,
            275
          ]
        },
        {
          "name": "最长上升子序列模型",
          "node": "dp",
          "ids": [
            1017,
            1014,
            482,
            1012,
            1016,
            1010,
            187,
            272
          ]
        },
        {
          "name": "背包模型",
          "node": "dp",
          "ids": [
            423,
            1024,
            1022,
            278,
            1023,
            1021,
            532,
            6,
            7,
            8,
            1019,
            1020,
            10,
            11,
            12,
            487,
            426,
            734,
            1013
          ]
        },
        {
          "name": "状态机模型",
          "node": "dp",
          "ids": [
            1049,
            1057,
            1058,
            1052,
            1053
          ]
        },
        {
          "name": "状态压缩 DP",
          "node": "dp",
          "ids": [
            1064,
            292,
            524,
            529,
            91,
            327
          ]
        },
        {
          "name": "区间 DP",
          "node": "dp",
          "ids": [
            1068,
            479,
            1069,
            321,
            320
          ]
        },
        {
          "name": "树形 DP",
          "node": "dp",
          "ids": [
            1072,
            1073,
            1074,
            1075,
            1077,
            323
          ]
        },
        {
          "name": "数位 DP",
          "node": "dp",
          "ids": [
            1081,
            1082,
            1083,
            1084,
            1085,
            1086
          ]
        },
        {
          "name": "单调队列优化 DP",
          "node": "dp",
          "ids": [
            135,
            1087,
            1088,
            1089,
            1090,
            1091
          ]
        },
        {
          "name": "斜率优化 DP",
          "node": "dp",
          "ids": [
            300,
            301,
            302,
            303
          ]
        }
      ]
    },
    {
      "id": "i2",
      "name": "第二章 搜索",
      "sections": [
        {
          "name": "Flood Fill 与连通性",
          "node": "search",
          "ids": [
            1097,
            1098,
            1106,
            1113
          ]
        },
        {
          "name": "最短路模型与多源 BFS",
          "node": "search",
          "ids": [
            1076,
            188,
            1100,
            173
          ]
        },
        {
          "name": "最小步数模型与双向广搜",
          "node": "search",
          "ids": [
            1107,
            190
          ]
        },
        {
          "name": "双端队列广搜",
          "node": "search",
          "ids": [
            175
          ]
        },
        {
          "name": "A* 与 IDA*",
          "node": "search",
          "ids": [
            178,
            179,
            180,
            181
          ]
        },
        {
          "name": "DFS 搜索顺序与剪枝",
          "node": "search",
          "ids": [
            1112,
            1116,
            1117,
            1118,
            165,
            166,
            167,
            168,
            170,
            171
          ]
        }
      ]
    },
    {
      "id": "i3",
      "name": "第三章 图论",
      "sections": [
        {
          "name": "单源最短路的建图方式",
          "node": "graph",
          "ids": [
            1129,
            1128,
            1127,
            1126,
            920,
            903
          ]
        },
        {
          "name": "单源最短路的综合应用",
          "node": "graph",
          "ids": [
            1135,
            340,
            342,
            341,
            1131,
            1134,
            383,
            1137
          ]
        },
        {
          "name": "Floyd 与最小生成树",
          "node": "graph",
          "ids": [
            1125,
            343,
            344,
            345,
            1140,
            1141,
            1142,
            1143,
            1144,
            1145,
            1146,
            1148,
            346,
            356
          ]
        },
        {
          "name": "SPFA 求负环与差分约束",
          "node": "graph",
          "ids": [
            904,
            361,
            1165,
            1169,
            362,
            1170,
            393
          ]
        },
        {
          "name": "最近公共祖先",
          "node": "graph",
          "ids": [
            1172,
            1171,
            352
          ]
        },
        {
          "name": "有向图强连通分量与拓扑排序",
          "node": "graph",
          "ids": [
            164,
            1174,
            1175,
            367,
            368,
            1191,
            1192,
            456
          ]
        },
        {
          "name": "无向图双连通分量与欧拉回路",
          "node": "graph",
          "ids": [
            395,
            1183,
            396,
            1123,
            1184,
            1124,
            1185
          ]
        },
        {
          "name": "二分图",
          "node": "graph",
          "ids": [
            257,
            372,
            376,
            378,
            379
          ]
        }
      ]
    },
    {
      "id": "i4",
      "name": "第四章 高级数据结构",
      "sections": [
        {
          "name": "并查集",
          "node": "graph",
          "ids": [
            237,
            1250,
            238,
            239,
            1252
          ]
        },
        {
          "name": "树状数组",
          "node": "prefix-hash",
          "ids": [
            241,
            242,
            243,
            244
          ]
        },
        {
          "name": "线段树",
          "node": null,
          "ids": [
            1275,
            245,
            246,
            1277,
            247
          ]
        },
        {
          "name": "可持久化数据结构",
          "node": null,
          "ids": [
            256,
            255
          ]
        },
        {
          "name": "平衡树 Treap",
          "node": null,
          "ids": [
            253,
            265
          ]
        },
        {
          "name": "AC 自动机",
          "node": "strings",
          "ids": [
            1282,
            1285
          ]
        }
      ]
    },
    {
      "id": "i5",
      "name": "第五章 数学知识",
      "sections": [
        {
          "name": "筛质数",
          "node": "number-counting",
          "ids": [
            196,
            1292,
            1293
          ]
        },
        {
          "name": "分解质因数与约数",
          "node": "number-counting",
          "ids": [
            197,
            1291,
            1294,
            198,
            200
          ]
        },
        {
          "name": "快速幂、同余与欧拉函数",
          "node": "number-counting",
          "ids": [
            1289,
            1290,
            203,
            222,
            202,
            1298,
            201,
            220
          ]
        },
        {
          "name": "矩阵乘法",
          "node": "dp",
          "ids": [
            1303,
            1304,
            1305
          ]
        },
        {
          "name": "组合计数",
          "node": "number-counting",
          "ids": [
            1307,
            1308,
            1309,
            1310,
            1312,
            1315,
            1316
          ]
        },
        {
          "name": "高斯消元",
          "node": null,
          "ids": [
            207,
            208
          ]
        },
        {
          "name": "容斥原理与概率期望",
          "node": "number-counting",
          "ids": [
            214,
            215,
            217,
            218
          ]
        },
        {
          "name": "博弈论",
          "node": "number-counting",
          "ids": [
            1319,
            1321,
            1322
          ]
        }
      ]
    },
    {
      "id": "i6",
      "name": "第六章 基础算法",
      "sections": [
        {
          "name": "位运算与递推递归",
          "node": "bitwise",
          "ids": [
            90,
            95,
            97,
            98
          ]
        },
        {
          "name": "前缀和与差分",
          "node": "prefix-hash",
          "ids": [
            99,
            100
          ]
        },
        {
          "name": "二分",
          "node": "binary-search",
          "ids": [
            102,
            113
          ]
        },
        {
          "name": "排序与 RMQ",
          "node": "sorting-greedy",
          "ids": [
            105,
            106,
            107,
            1273
          ]
        }
      ]
    }
  ]
});
  const TITLES = Object.freeze({
  "2": "01 背包问题",
  "3": "完全背包问题",
  "4": "多重背包问题 I",
  "5": "多重背包问题 II",
  "6": "多重背包问题 III",
  "7": "混合背包问题",
  "8": "二维费用的背包问题",
  "9": "分组背包问题",
  "10": "有依赖的背包问题",
  "11": "背包问题求方案数",
  "12": "背包问题求具体方案",
  "90": "64 位整数乘法",
  "91": "最短 Hamilton 路径",
  "95": "费解的开关",
  "97": "约数之和",
  "98": "分形之城",
  "99": "激光炸弹",
  "100": "增减序列",
  "102": "最佳牛围栏",
  "104": "货仓选址",
  "105": "七夕祭",
  "106": "动态中位数",
  "107": "超快速排序",
  "113": "特殊排序",
  "125": "耍杂技的牛",
  "135": "最大子序和",
  "143": "最大异或对",
  "148": "合并果子",
  "154": "滑动窗口",
  "164": "可达性统计",
  "165": "小猫爬山",
  "166": "数独",
  "167": "木棒",
  "168": "生日蛋糕",
  "170": "加成序列",
  "171": "送礼物",
  "173": "矩阵距离",
  "175": "电路维修",
  "178": "第 K 短路",
  "179": "八数码",
  "180": "排书",
  "181": "回转游戏",
  "187": "导弹防御系统",
  "188": "武士风度的牛",
  "190": "字串变换",
  "196": "质数距离",
  "197": "阶乘分解",
  "198": "反素数",
  "200": "Hankson 的趣味题",
  "201": "可见的点",
  "202": "最幸运的数字",
  "203": "同余方程",
  "204": "表达整数的奇怪方式",
  "207": "球形空间产生器",
  "208": "开关问题",
  "214": "Devu 和鲜花",
  "215": "破译密码",
  "217": "绿豆蛙的归宿",
  "218": "扑克牌",
  "220": "最大公约数",
  "222": "青蛙的约会",
  "237": "程序自动分析",
  "238": "银河英雄传说",
  "239": "奇偶游戏",
  "240": "食物链",
  "241": "楼兰图腾",
  "242": "一个简单的整数问题",
  "243": "一个简单的整数问题 2",
  "244": "谜一样的牛",
  "245": "你能回答这些问题吗",
  "246": "区间最大公约数",
  "247": "亚特兰蒂斯",
  "253": "普通平衡树",
  "255": "第 K 小数",
  "256": "最大异或和",
  "257": "关押罪犯",
  "265": "营业额统计",
  "272": "最长公共上升子序列",
  "275": "传纸条",
  "278": "数字组合",
  "282": "石子合并",
  "285": "没有上司的舞会",
  "291": "蒙德里安的梦想",
  "292": "炮兵阵地",
  "300": "任务安排 1",
  "301": "任务安排 2",
  "302": "任务安排 3",
  "303": "运输小猫",
  "320": "能量项链",
  "321": "棋盘分割",
  "323": "战略游戏",
  "327": "玉米田",
  "338": "计数问题",
  "340": "通信线路",
  "341": "最优贸易",
  "342": "道路与航线",
  "343": "排序",
  "344": "观光之旅",
  "345": "牛站",
  "346": "走廊泼水节",
  "352": "闇の連鎖",
  "356": "次小生成树",
  "361": "观光奶牛",
  "362": "区间",
  "367": "学校网络",
  "368": "银河",
  "372": "棋盘覆盖",
  "376": "机器任务",
  "378": "骑士放置",
  "379": "捉迷藏",
  "383": "观光",
  "393": "雇佣收银员",
  "395": "冗余路径",
  "396": "矿场搭建",
  "423": "采药",
  "426": "开心的金明",
  "456": "车站分级",
  "479": "加分二叉树",
  "482": "合唱队形",
  "487": "金明的预算方案",
  "524": "愤怒的小鸟",
  "529": "宝藏",
  "532": "货币系统",
  "734": "能量石",
  "785": "快速排序",
  "786": "第 k 个数",
  "787": "归并排序",
  "788": "逆序对的数量",
  "789": "数的范围",
  "790": "数的三次方根",
  "791": "高精度加法",
  "792": "高精度减法",
  "793": "高精度乘法",
  "794": "高精度除法",
  "795": "前缀和",
  "796": "子矩阵的和",
  "797": "差分",
  "798": "差分矩阵",
  "799": "最长连续不重复子序列",
  "800": "数组元素的目标和",
  "801": "二进制中 1 的个数",
  "802": "区间和",
  "803": "区间合并",
  "826": "单链表",
  "827": "双链表",
  "828": "模拟栈",
  "829": "模拟队列",
  "830": "单调栈",
  "831": "KMP 字符串",
  "835": "Trie 字符串统计",
  "836": "合并集合",
  "837": "连通块中点的数量",
  "838": "堆排序",
  "839": "模拟堆",
  "840": "模拟散列表",
  "841": "字符串哈希",
  "842": "排列数字",
  "843": "n-皇后问题",
  "844": "走迷宫",
  "845": "八数码",
  "846": "树的重心",
  "847": "图中点的层次",
  "848": "有向图的拓扑序列",
  "849": "Dijkstra 求最短路 I",
  "850": "Dijkstra 求最短路 II",
  "851": "SPFA 求最短路",
  "852": "SPFA 判断负环",
  "853": "有边数限制的最短路",
  "854": "Floyd 求最短路",
  "858": "Prim 算法求最小生成树",
  "859": "Kruskal 算法求最小生成树",
  "860": "染色法判定二分图",
  "861": "二分图的最大匹配",
  "866": "试除法判定质数",
  "867": "分解质因数",
  "868": "筛质数",
  "869": "试除法求约数",
  "870": "约数个数",
  "871": "约数之和",
  "872": "最大公约数",
  "873": "欧拉函数",
  "874": "筛法求欧拉函数",
  "875": "快速幂",
  "876": "快速幂求逆元",
  "877": "扩展欧几里得算法",
  "878": "线性同余方程",
  "883": "高斯消元解线性方程组",
  "884": "高斯消元解异或线性方程组",
  "885": "求组合数 I",
  "886": "求组合数 II",
  "887": "求组合数 III",
  "888": "求组合数 IV",
  "889": "满足条件的 01 序列",
  "890": "能被整除的数",
  "891": "Nim 游戏",
  "892": "台阶-Nim 游戏",
  "893": "集合-Nim 游戏",
  "894": "拆分-Nim 游戏",
  "895": "最长上升子序列",
  "896": "最长上升子序列 II",
  "897": "最长公共子序列",
  "898": "数字三角形",
  "899": "编辑距离",
  "900": "整数划分",
  "901": "滑雪",
  "902": "最短编辑距离",
  "903": "昂贵的聘礼",
  "904": "虫洞",
  "905": "区间选点",
  "906": "区间分组",
  "907": "区间覆盖",
  "908": "最大不相交区间数量",
  "913": "排队打水",
  "920": "最优乘车",
  "1010": "拦截导弹",
  "1012": "友好城市",
  "1013": "机器分配",
  "1014": "登山",
  "1015": "摘花生",
  "1016": "最大上升子序列和",
  "1017": "怪盗基德的滑翔翼",
  "1018": "最低通行费",
  "1019": "庆功会",
  "1020": "潜水员",
  "1021": "货币系统",
  "1022": "宠物小精灵之收服",
  "1023": "买书",
  "1024": "装箱问题",
  "1027": "方格取数",
  "1049": "大盗阿福",
  "1052": "设计密码",
  "1053": "修复 DNA",
  "1057": "股票买卖 IV",
  "1058": "股票买卖 V",
  "1064": "小国王",
  "1068": "环形石子合并",
  "1069": "凸多边形的划分",
  "1072": "树的最长路径",
  "1073": "树的中心",
  "1074": "二叉苹果树",
  "1075": "数字转换",
  "1076": "迷宫问题",
  "1077": "皇宫看守",
  "1081": "度的数量",
  "1082": "数字游戏",
  "1083": "Windy 数",
  "1084": "数字游戏 II",
  "1085": "不要 62",
  "1086": "恨 7 不成妻",
  "1087": "修剪草坪",
  "1088": "旅行问题",
  "1089": "烽火传递",
  "1090": "绿色通道",
  "1091": "理想的正方形",
  "1097": "池塘计数",
  "1098": "城堡问题",
  "1100": "抓住那头牛",
  "1106": "山峰和山谷",
  "1107": "魔板",
  "1112": "迷宫",
  "1113": "红与黑",
  "1116": "马走日",
  "1117": "单词接龙",
  "1118": "分成互质组",
  "1123": "铲雪车",
  "1124": "骑马修栅栏",
  "1125": "牛的旅行",
  "1126": "最小花费",
  "1127": "香甜的黄油",
  "1128": "信使",
  "1129": "热浪",
  "1131": "拯救大兵瑞恩",
  "1134": "最短路计数",
  "1135": "新年好",
  "1137": "选择最佳线路",
  "1140": "最短网络",
  "1141": "局域网",
  "1142": "繁忙的都市",
  "1143": "联络员",
  "1144": "连接格点",
  "1145": "北极通讯网络",
  "1146": "新的开始",
  "1148": "秘密的牛奶运输",
  "1165": "单词环",
  "1169": "糖果",
  "1170": "排队布局",
  "1171": "距离",
  "1172": "祖孙询问",
  "1174": "受欢迎的牛",
  "1175": "最大半连通子图",
  "1183": "电力",
  "1184": "欧拉回路",
  "1185": "单词游戏",
  "1191": "家谱树",
  "1192": "奖金",
  "1250": "格子游戏",
  "1252": "搭配购买",
  "1273": "天才的记忆",
  "1275": "最大数",
  "1277": "维护序列",
  "1282": "搜索关键词",
  "1285": "单词",
  "1289": "序列的第 k 个数",
  "1290": "越狱",
  "1291": "轻拍牛头",
  "1292": "哥德巴赫猜想",
  "1293": "夏洛克和他的女朋友",
  "1294": "樱花",
  "1298": "曹冲养猪",
  "1303": "斐波那契前 n 项和",
  "1304": "佳佳的斐波那契",
  "1305": "GT 考试",
  "1307": "牡牛和牝牛",
  "1308": "方程的解",
  "1309": "车的放置",
  "1310": "数三角形",
  "1312": "序列统计",
  "1315": "网格",
  "1316": "有趣的数列",
  "1319": "移棋子游戏",
  "1321": "取石子",
  "1322": "取石子游戏",
  "2816": "判断子序列",
  "3302": "表达式求值"
});
  const NODE_EXTRA = Object.freeze({
    simulation: Object.freeze([95, 803, 828, 829, 839]),
    bitwise: Object.freeze([143, 91, 291, 1064, 292, 524, 529, 327]),
    'monotonic-stack': Object.freeze([828, 829, 3302, 135, 1087, 1088, 1089, 1090, 1091]),
    'two-pointers': Object.freeze([154])
  });
  const PROBLEMS = [];
  const BY_ID = Object.create(null);
  for (const course of COURSE_ORDER) {
    for (const chapter of CHAPTERS[course]) {
      for (const section of chapter.sections) {
        for (const id of section.ids) {
          const problem = Object.freeze({ id, title: TITLES[id], course, tier: COURSE_META[course].tier, chapterId: chapter.id, chapterName: chapter.name, sectionId: section.id, sectionName: section.name, node: section.node || null });
          PROBLEMS.push(problem); BY_ID[id] = problem;
        }
      }
    }
  }
  Object.freeze(PROBLEMS);
  // 课程、章节与考点清单在模块初始化时建立一次索引，渲染筛选时不再反复扫描 324 道题。
  const BY_COURSE = new Map(COURSE_ORDER.map(course => [course, PROBLEMS.filter(p => p.course === course)]));
  const CHAPTER_IDS = new Map();
  for (const course of COURSE_ORDER) {
    for (const chapter of CHAPTERS[course]) {
      const ids = [];
      for (const section of chapter.sections) for (const id of section.ids) if (BY_ID[id]) ids.push(id);
      CHAPTER_IDS.set(chapter, ids);
    }
  }
  const NODE_IDS = Object.create(null);
  for (const nodeId of new Set([...PROBLEMS.map(p => p.node).filter(Boolean), ...Object.keys(NODE_EXTRA)])) {
    const ids = new Set();
    for (const p of PROBLEMS) if (p.node === nodeId) ids.add(p.id);
    for (const id of (NODE_EXTRA[nodeId] || [])) if (BY_ID[id]) ids.add(id);
    NODE_IDS[nodeId] = Object.freeze([...ids]);
  }
  const NODE_PROBLEMS = new Map(Object.entries(NODE_IDS).map(([nodeId, ids]) => {
    const members = new Set(ids);
    return [nodeId, PROBLEMS.filter(p => members.has(p.id))];
  }));
  function contentIdFor(id) { const n = Number(id); return Number.isInteger(n) && n > 0 && n <= 9999999 ? (n <= 12 ? n : n + CONTENT_OFFSET) : 0; }
  function problemById(id) { return BY_ID[Number(id)] || null; }
  function titleOf(id) { const p = problemById(id); return p ? p.title : ""; }
  function courseProblems(course, doneSet) {
    const done = doneSet instanceof Set ? doneSet : new Set(Array.isArray(doneSet) ? doneSet.map(Number) : []);
    const source = course === "all" ? PROBLEMS : (BY_COURSE.get(course) || []);
    return source.map(p => ({ ...p, done: done.has(p.id) }));
  }
  function nodeIdsFor(nodeId) {
    return (NODE_IDS[nodeId] || []).slice();
  }
  function nodeProblems(nodeId, doneSet) {
    const done = doneSet instanceof Set ? doneSet : new Set(Array.isArray(doneSet) ? doneSet.map(Number) : []);
    return (NODE_PROBLEMS.get(nodeId) || []).map(p => ({ ...p, done: done.has(p.id) }));
  }
  function courseSummary(course, doneSet) {
    const done = doneSet instanceof Set ? doneSet : new Set(Array.isArray(doneSet) ? doneSet.map(Number) : []);
    const chapters = (course === "all" ? [...CHAPTERS.basic, ...CHAPTERS.improve] : CHAPTERS[course] || []).map(ch => {
      const ids = CHAPTER_IDS.get(ch) || [];
      let doneCount = 0;
      for (const id of ids) if (done.has(id)) doneCount++;
      return { ...ch, total: ids.length, done: doneCount };
    });
    return { total: chapters.reduce((n, c) => n + c.total, 0), done: chapters.reduce((n, c) => n + c.done, 0), chapters };
  }
  const api = { COURSE_META, COURSE_ORDER, CHAPTERS, TITLES, PROBLEMS, NODE_EXTRA, contentIdFor, problemById, titleOf, courseProblems, nodeIdsFor, nodeProblems, courseSummary };
  if (typeof module === "object" && module.exports) module.exports = api; else globalThis.OJAcwingBank = api;
})();
