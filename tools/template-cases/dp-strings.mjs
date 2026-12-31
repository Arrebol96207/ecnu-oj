// tools/template-cases/dp-strings.mjs
// 由 tpl-dp 维护：DP / 字符串提高 / 贪心 共 17 个新增模板的完整可编译测试程序。
// 约定：每项 name 即模板名；code 是完整 C++17 程序（自身包含模板 pre + code），程序内用 cin.rdbuf 依次喂入多组场景，
// 每组场景实际调用一次模板代码，每个场景打印一行（AC 自动机按模式串个数打印，n=0 时无输出）。
// expect 为所有场景输出行按顺序拼成的列表；期望值由独立 oracle（暴力枚举 / 记忆化递归 / 二维拷贝 DP 等）预先算出。
// 运行：把 code 写入 .cpp，用 g++ -std=c++17 -O2 -Wall -Wextra 编译，stdin 留空运行，逐行比对（去行尾空白）。
export default [
  {
    name: "01 背包（一维倒序）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 01 背包：先读物品数 n、背包容量 V，再读 n 行 w[i] v[i]
    int n, V;
    cin >> n >> V;
    vector<int> w(n + 1), val(n + 1);
    for(int i = 1; i <= n; i++) cin >> w[i] >> val[i];

    vector<long long> dp(V + 1, 0);            // dp[j]：容量不超过 j 时的最大价值
    for(int i = 1; i <= n; i++)
        for(int j = V; j >= w[i]; j--)         // 倒序：保证每件物品只用一次
            dp[j] = max(dp[j], dp[j - w[i]] + val[i]);

    cout << dp[V] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(4 5
1 2
2 4
3 4
4 5
)DP",
        R"DP(0 10
)DP",
        R"DP(3 0
1 5
2 6
3 7
)DP",
        R"DP(3 10
2 -5
3 -1
4 -3
)DP",
        R"DP(4 6
2 -5
3 4
4 -3
1 2
)DP",
        R"DP(5 7
3 4
3 4
3 4
8 100
2 3
)DP",
        R"DP(30 30
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
1 1000000000
)DP",
        R"DP(12 50
10 14
3 14
7 1
5 25
8 -10
6 28
11 15
12 -8
6 11
2 28
8 34
1 -3
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "8",
      "0",
      "0",
      "0",
      "6",
      "8",
      "30000000000",
      "158",
    ],
  },
  {
    name: "多重背包（二进制拆分优化）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 多重背包：先读物品种数 n、容量 V，再读 n 行 w v s（体积、价值、件数）
    int n, V;
    cin >> n >> V;
    vector<long long> dp(V + 1, 0);
    for(int i = 0; i < n; i++){
        int w, v;
        long long s;
        cin >> w >> v >> s;
        for(long long k = 1; s > 0; k <<= 1){   // 二进制拆分：1, 2, 4, ...，最后一份是余数
            long long take = min(k, s);
            s -= take;
            long long ww = w * take, vv = v * take;
            for(int j = V; j >= ww; j--)        // 拆出的一组按 01 背包倒序处理
                dp[j] = max(dp[j], dp[j - ww] + vv);
        }
    }
    cout << dp[V] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(4 5
1 2 3
2 4 1
3 4 3
4 5 2
)DP",
        R"DP(3 10
2 5 0
3 7 0
4 9 1
)DP",
        R"DP(2 10
2 -5 3
3 -2 4
)DP",
        R"DP(2 5
6 100 5
2 3 10
)DP",
        R"DP(2 3000
3 1000000000 100000
5 2000000000 50000
)DP",
        R"DP(2 20
4 7 13
6 9 7
)DP",
        R"DP(1 1000
7 1000000000 2000000000
)DP",
        R"DP(8 60
7 0 7
7 -1 0
5 2 14
3 17 12
1 -4 15
6 10 0
7 17 2
1 12 9
)DP",
        R"DP(3 12
3 5 1
3 5 7
5 8 2
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "10",
      "9",
      "0",
      "6",
      "1200000000000",
      "35",
      "142000000000",
      "346",
      "20",
    ],
  },
  {
    name: "分组背包",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 分组背包：先读组数 n、容量 V；每组先读件数 s，再读 s 行 w v
    int n, V;
    cin >> n >> V;
    vector<long long> dp(V + 1, 0);
    for(int g = 0; g < n; g++){
        int s;
        cin >> s;
        vector<int> w(s), val(s);
        for(int i = 0; i < s; i++) cin >> w[i] >> val[i];
        for(int j = V; j >= 0; j--)            // 容量倒序，保证每组至多选一件
            for(int i = 0; i < s; i++)
                if(j >= w[i]) dp[j] = max(dp[j], dp[j - w[i]] + val[i]);
    }
    cout << dp[V] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(3 5
2
1 2
2 4
1
3 4
1
4 5
)DP",
        R"DP(0 10
)DP",
        R"DP(3 6
0
1
7 10
2
2 3
3 4
)DP",
        R"DP(2 10
2
3 -5
4 -2
1
2 -1
)DP",
        R"DP(2 0
2
1 5
1 6
2
2 7
3 8
)DP",
        R"DP(2 3
3
4 100
5 200
6 300
1
3 9
)DP",
        R"DP(4 25
3
2 23
12 27
11 17
2
12 1
12 20
1
8 16
2
3 3
6 3
)DP",
        R"DP(3 12
3
2 6
2 7
3 9
2
3 8
4 10
1
5 1
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "8",
      "0",
      "4",
      "0",
      "0",
      "9",
      "62",
      "20",
    ],
  },
  {
    name: "二维费用背包",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 二维费用背包：先读 n、体积上限 V、重量上限 M，再读 n 行 w1 w2 val
    int n, V, M;
    cin >> n >> V >> M;
    vector<vector<long long>> dp(V + 1, vector<long long>(M + 1, 0));
    for(int i = 0; i < n; i++){
        int w1, w2;
        long long val;
        cin >> w1 >> w2 >> val;
        for(int j = V; j >= w1; j--)           // 两维都倒序：每件物品至多一次
            for(int k = M; k >= w2; k--)
                dp[j][k] = max(dp[j][k], dp[j - w1][k - w2] + val);
    }
    cout << dp[V][M] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(4 5 6
1 2 3
2 4 4
3 4 5
4 5 6
)DP",
        R"DP(0 5 5
)DP",
        R"DP(2 0 5
1 2 10
2 3 20
)DP",
        R"DP(2 5 0
1 2 10
2 3 20
)DP",
        R"DP(3 5 5
1 1 -1
2 2 -2
3 3 -3
)DP",
        R"DP(4 4 4
2 2 5
2 2 5
1 3 4
3 1 4
)DP",
        R"DP(3 100 100
50 50 5000000000
50 50 5000000000
40 60 6000000000
)DP",
        R"DP(8 20 20
9 1 1
5 2 7
1 8 9
4 10 12
9 8 24
7 9 13
8 6 8
2 2 12
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "8",
      "0",
      "0",
      "0",
      "0",
      "10",
      "10000000000",
      "52",
    ],
  },
  {
    name: "最长上升子序列（贪心+二分）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 最长上升子序列（严格递增）：先读 n，再读 n 个整数，输出长度，O(n log n)
    int n;
    cin >> n;
    vector<int> a(n);
    for(int i = 0; i < n; i++) cin >> a[i];

    vector<int> tails;                         // tails[k]：长度为 k+1 的上升子序列的最小结尾
    for(int x : a){
        auto it = lower_bound(tails.begin(), tails.end(), x);   // 第一个 >= x 的位置（严格上升）
        if(it == tails.end()) tails.push_back(x);
        else *it = x;
    }
    cout << tails.size() << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(7
3 1 2 1 8 5 6
)DP",
        R"DP(0
)DP",
        R"DP(5
4 4 4 4 4
)DP",
        R"DP(6
9 8 7 6 5 4
)DP",
        R"DP(8
-3 -1 -2 0 -1 2 1 3
)DP",
        R"DP(1
-5
)DP",
        R"DP(7
1 7 3 5 9 4 8
)DP",
        R"DP(50
-17 -1 -11 -9 14 6 2 -3 14 1 17 -17 -13 -5 -2 -2 -3 -6 10 2 -13 -13 -14 -6 -1 -7 15 -13 2 -15 -7 -11 -18 16 18 -19 -4 -5 19 5 20 -2 9 14 1 -19 -19 18 -14 12
)DP",
        R"DP(2000
56 1 2 3 4 5 6 28 8 9 10 11 12 13 -34 15 16 17 18 19 20 100 22 23 24 25 26 27 -63 29 30 31 32 33 34 -79 36 37 38 39 40 41 23 43 44 45 46 47 48 -47 50 51 52 53 54 55 -88 57 58 59 60 61 62 -28 64 65 66 67 68 69 -11 71 72 73 74 75 76 31 78 79 80 81 82 83 -73 85 86 87 88 89 90 -38 92 93 94 95 96 97 -92 99 100 101 102 103 104 -43 106 107 108 109 110 111 60 113 114 115 116 117 118 89 120 121 122 123 124 125 -59 127 128 129 130 131 132 -27 134 135 136 137 138 139 -64 141 142 143 144 145 146 81 148 149 150 151 152 153 75 155 156 157 158 159 160 -6 162 163 164 165 166 167 -86 169 170 171 172 173 174 53 176 177 178 179 180 181 96 183 184 185 186 187 188 -97 190 191 192 193 194 195 -87 197 198 199 200 201 202 -95 204 205 206 207 208 209 -54 211 212 213 214 215 216 86 218 219 220 221 222 223 88 225 226 227 228 229 230 71 232 233 234 235 236 237 -9 239 240 241 242 243 244 5 246 247 248 249 250 251 99 253 254 255 256 257 258 -94 260 261 262 263 264 265 -26 267 268 269 270 271 272 -82 274 275 276 277 278 279 40 281 282 283 284 285 286 -61 288 289 290 291 292 293 -78 295 296 297 298 299 300 36 302 303 304 305 306 307 8 309 310 311 312 313 314 13 316 317 318 319 320 321 -73 323 324 325 326 327 328 27 330 331 332 333 334 335 -3 337 338 339 340 341 342 62 344 345 346 347 348 349 -6 351 352 353 354 355 356 29 358 359 360 361 362 363 90 365 366 367 368 369 370 -74 372 373 374 375 376 377 49 379 380 381 382 383 384 34 386 387 388 389 390 391 -50 393 394 395 396 397 398 -40 400 401 402 403 404 405 52 407 408 409 410 411 412 -40 414 415 416 417 418 419 -61 421 422 423 424 425 426 -1 428 429 430 431 432 433 -86 435 436 437 438 439 440 -23 442 443 444 445 446 447 73 449 450 451 452 453 454 -14 456 457 458 459 460 461 -1 463 464 465 466 467 468 63 470 471 472 473 474 475 5 477 478 479 480 481 482 27 484 485 486 487 488 489 -94 491 492 493 494 495 496 -10 498 499 500 501 502 503 -92 505 506 507 508 509 510 79 512 513 514 515 516 517 -12 519 520 521 522 523 524 71 526 527 528 529 530 531 -49 533 534 535 536 537 538 -99 540 541 542 543 544 545 93 547 548 549 550 551 552 18 554 555 556 557 558 559 67 561 562 563 564 565 566 65 568 569 570 571 572 573 33 575 576 577 578 579 580 -65 582 583 584 585 586 587 24 589 590 591 592 593 594 -55 596 597 598 599 600 601 -97 603 604 605 606 607 608 6 610 611 612 613 614 615 -38 617 618 619 620 621 622 2 624 625 626 627 628 629 95 631 632 633 634 635 636 26 638 639 640 641 642 643 50 645 646 647 648 649 650 32 652 653 654 655 656 657 83 659 660 661 662 663 664 -36 666 667 668 669 670 671 -92 673 674 675 676 677 678 28 680 681 682 683 684 685 -49 687 688 689 690 691 692 -41 694 695 696 697 698 699 -60 701 702 703 704 705 706 58 708 709 710 711 712 713 70 715 716 717 718 719 720 50 722 723 724 725 726 727 97 729 730 731 732 733 734 85 736 737 738 739 740 741 -7 743 744 745 746 747 748 0 750 751 752 753 754 755 9 757 758 759 760 761 762 99 764 765 766 767 768 769 -66 771 772 773 774 775 776 34 778 779 780 781 782 783 84 785 786 787 788 789 790 19 792 793 794 795 796 797 -96 799 800 801 802 803 804 6 806 807 808 809 810 811 98 813 814 815 816 817 818 -8 820 821 822 823 824 825 39 827 828 829 830 831 832 -12 834 835 836 837 838 839 21 841 842 843 844 845 846 -24 848 849 850 851 852 853 83 855 856 857 858 859 860 -28 862 863 864 865 866 867 93 869 870 871 872 873 874 0 876 877 878 879 880 881 14 883 884 885 886 887 888 92 890 891 892 893 894 895 31 897 898 899 900 901 902 98 904 905 906 907 908 909 94 911 912 913 914 915 916 69 918 919 920 921 922 923 -93 925 926 927 928 929 930 17 932 933 934 935 936 937 67 939 940 941 942 943 944 -90 946 947 948 949 950 951 94 953 954 955 956 957 958 49 960 961 962 963 964 965 -80 967 968 969 970 971 972 -94 974 975 976 977 978 979 -88 981 982 983 984 985 986 -56 988 989 990 991 992 993 19 995 996 997 998 999 1000 -51 1002 1003 1004 1005 1006 1007 92 1009 1010 1011 1012 1013 1014 39 1016 1017 1018 1019 1020 1021 72 1023 1024 1025 1026 1027 1028 69 1030 1031 1032 1033 1034 1035 -96 1037 1038 1039 1040 1041 1042 -29 1044 1045 1046 1047 1048 1049 -13 1051 1052 1053 1054 1055 1056 56 1058 1059 1060 1061 1062 1063 48 1065 1066 1067 1068 1069 1070 -80 1072 1073 1074 1075 1076 1077 80 1079 1080 1081 1082 1083 1084 -31 1086 1087 1088 1089 1090 1091 -58 1093 1094 1095 1096 1097 1098 -5 1100 1101 1102 1103 1104 1105 96 1107 1108 1109 1110 1111 1112 7 1114 1115 1116 1117 1118 1119 30 1121 1122 1123 1124 1125 1126 -58 1128 1129 1130 1131 1132 1133 76 1135 1136 1137 1138 1139 1140 6 1142 1143 1144 1145 1146 1147 10 1149 1150 1151 1152 1153 1154 -30 1156 1157 1158 1159 1160 1161 -3 1163 1164 1165 1166 1167 1168 -56 1170 1171 1172 1173 1174 1175 -26 1177 1178 1179 1180 1181 1182 21 1184 1185 1186 1187 1188 1189 95 1191 1192 1193 1194 1195 1196 -4 1198 1199 1200 1201 1202 1203 -23 1205 1206 1207 1208 1209 1210 18 1212 1213 1214 1215 1216 1217 29 1219 1220 1221 1222 1223 1224 100 1226 1227 1228 1229 1230 1231 90 1233 1234 1235 1236 1237 1238 11 1240 1241 1242 1243 1244 1245 60 1247 1248 1249 1250 1251 1252 55 1254 1255 1256 1257 1258 1259 80 1261 1262 1263 1264 1265 1266 25 1268 1269 1270 1271 1272 1273 59 1275 1276 1277 1278 1279 1280 23 1282 1283 1284 1285 1286 1287 17 1289 1290 1291 1292 1293 1294 88 1296 1297 1298 1299 1300 1301 -71 1303 1304 1305 1306 1307 1308 37 1310 1311 1312 1313 1314 1315 32 1317 1318 1319 1320 1321 1322 -79 1324 1325 1326 1327 1328 1329 75 1331 1332 1333 1334 1335 1336 98 1338 1339 1340 1341 1342 1343 -71 1345 1346 1347 1348 1349 1350 40 1352 1353 1354 1355 1356 1357 -36 1359 1360 1361 1362 1363 1364 100 1366 1367 1368 1369 1370 1371 76 1373 1374 1375 1376 1377 1378 -61 1380 1381 1382 1383 1384 1385 -30 1387 1388 1389 1390 1391 1392 -18 1394 1395 1396 1397 1398 1399 24 1401 1402 1403 1404 1405 1406 -54 1408 1409 1410 1411 1412 1413 6 1415 1416 1417 1418 1419 1420 -88 1422 1423 1424 1425 1426 1427 30 1429 1430 1431 1432 1433 1434 31 1436 1437 1438 1439 1440 1441 -48 1443 1444 1445 1446 1447 1448 2 1450 1451 1452 1453 1454 1455 -85 1457 1458 1459 1460 1461 1462 -48 1464 1465 1466 1467 1468 1469 -11 1471 1472 1473 1474 1475 1476 -96 1478 1479 1480 1481 1482 1483 25 1485 1486 1487 1488 1489 1490 77 1492 1493 1494 1495 1496 1497 -13 1499 1500 1501 1502 1503 1504 -23 1506 1507 1508 1509 1510 1511 -47 1513 1514 1515 1516 1517 1518 67 1520 1521 1522 1523 1524 1525 -65 1527 1528 1529 1530 1531 1532 32 1534 1535 1536 1537 1538 1539 91 1541 1542 1543 1544 1545 1546 -60 1548 1549 1550 1551 1552 1553 23 1555 1556 1557 1558 1559 1560 58 1562 1563 1564 1565 1566 1567 -59 1569 1570 1571 1572 1573 1574 -13 1576 1577 1578 1579 1580 1581 28 1583 1584 1585 1586 1587 1588 -99 1590 1591 1592 1593 1594 1595 -58 1597 1598 1599 1600 1601 1602 14 1604 1605 1606 1607 1608 1609 71 1611 1612 1613 1614 1615 1616 -62 1618 1619 1620 1621 1622 1623 -24 1625 1626 1627 1628 1629 1630 31 1632 1633 1634 1635 1636 1637 -81 1639 1640 1641 1642 1643 1644 87 1646 1647 1648 1649 1650 1651 -51 1653 1654 1655 1656 1657 1658 50 1660 1661 1662 1663 1664 1665 -78 1667 1668 1669 1670 1671 1672 -87 1674 1675 1676 1677 1678 1679 -68 1681 1682 1683 1684 1685 1686 29 1688 1689 1690 1691 1692 1693 -55 1695 1696 1697 1698 1699 1700 -35 1702 1703 1704 1705 1706 1707 64 1709 1710 1711 1712 1713 1714 58 1716 1717 1718 1719 1720 1721 -87 1723 1724 1725 1726 1727 1728 47 1730 1731 1732 1733 1734 1735 95 1737 1738 1739 1740 1741 1742 -54 1744 1745 1746 1747 1748 1749 71 1751 1752 1753 1754 1755 1756 77 1758 1759 1760 1761 1762 1763 22 1765 1766 1767 1768 1769 1770 -4 1772 1773 1774 1775 1776 1777 -16 1779 1780 1781 1782 1783 1784 -93 1786 1787 1788 1789 1790 1791 20 1793 1794 1795 1796 1797 1798 3 1800 1801 1802 1803 1804 1805 -15 1807 1808 1809 1810 1811 1812 -64 1814 1815 1816 1817 1818 1819 2 1821 1822 1823 1824 1825 1826 24 1828 1829 1830 1831 1832 1833 41 1835 1836 1837 1838 1839 1840 -29 1842 1843 1844 1845 1846 1847 -72 1849 1850 1851 1852 1853 1854 100 1856 1857 1858 1859 1860 1861 -47 1863 1864 1865 1866 1867 1868 94 1870 1871 1872 1873 1874 1875 -55 1877 1878 1879 1880 1881 1882 67 1884 1885 1886 1887 1888 1889 82 1891 1892 1893 1894 1895 1896 53 1898 1899 1900 1901 1902 1903 64 1905 1906 1907 1908 1909 1910 -81 1912 1913 1914 1915 1916 1917 89 1919 1920 1921 1922 1923 1924 19 1926 1927 1928 1929 1930 1931 27 1933 1934 1935 1936 1937 1938 71 1940 1941 1942 1943 1944 1945 -70 1947 1948 1949 1950 1951 1952 -68 1954 1955 1956 1957 1958 1959 74 1961 1962 1963 1964 1965 1966 15 1968 1969 1970 1971 1972 1973 87 1975 1976 1977 1978 1979 1980 12 1982 1983 1984 1985 1986 1987 93 1989 1990 1991 1992 1993 1994 -18 1996 1997 1998 1999
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "4",
      "0",
      "1",
      "1",
      "5",
      "1",
      "4",
      "11",
      "1714",
    ],
  },
  {
    name: "最长公共子序列",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 最长公共子序列：读入两个字符串 a、b（不含空格），输出 LCS 长度
    string a, b;
    cin >> a >> b;
    int n = a.size(), m = b.size();
    vector<vector<int>> dp(n + 1, vector<int>(m + 1, 0));
    for(int i = 1; i <= n; i++)
        for(int j = 1; j <= m; j++){
            if(a[i - 1] == b[j - 1]) dp[i][j] = dp[i - 1][j - 1] + 1;
            else dp[i][j] = max(dp[i - 1][j], dp[i][j - 1]);
        }
    cout << dp[n][m] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(acbd
abedc
)DP",
        R"DP(aaaa
aaaa
)DP",
        R"DP(abc
def
)DP",
        R"DP(abc

)DP",
        R"DP(z
z
)DP",
        R"DP(z
y
)DP",
        R"DP(abcba
abcabc
)DP",
        R"DP(baababbbbbaabbbababaababbbaaba
baababaababbbbababbabaaaaabaab
)DP",
        R"DP(babdcadaabbdcadcaddacbacbccdbcabacccbaaacbddcbbacbdabdabbdaaacccacddcdcadcacbaacdbadaaddbcbcdaadbccb
cbadabdbabacdcabdbbadaddaddaccbcbcdccdabbbdcbcbbdbdadcdcdbacabcadcaadbdaadccdddaaadabcbdccdcddbadddc
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "3",
      "4",
      "0",
      "0",
      "1",
      "0",
      "4",
      "24",
      "64",
    ],
  },
  {
    name: "最短编辑距离",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 最短编辑距离：把字符串 a 变成 b 的最少操作数（插入 / 删除 / 替换各算 1 次）
    string a, b;
    cin >> a >> b;
    int n = a.size(), m = b.size();
    vector<vector<int>> dp(n + 1, vector<int>(m + 1, 0));
    for(int i = 0; i <= n; i++) dp[i][0] = i;  // 删光
    for(int j = 0; j <= m; j++) dp[0][j] = j;  // 全插入
    for(int i = 1; i <= n; i++)
        for(int j = 1; j <= m; j++){
            if(a[i - 1] == b[j - 1]) dp[i][j] = dp[i - 1][j - 1];
            else dp[i][j] = min({dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]}) + 1;
            // 三种操作：替换 a[i-1] / 删除 a[i-1] / 在 a 末尾插入 b[j-1]
        }
    cout << dp[n][m] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(horse
ros
)DP",
        R"DP(intention
execution
)DP",
        R"DP(abc
abc
)DP",
        R"DP(abc

)DP",
        R"DP(abcdef

)DP",
        R"DP(kitten
sitting
)DP",
        R"DP(cat
cut
)DP",
        R"DP(abcd
dcba
)DP",
        R"DP(bbccbacc
cabbccbc
)DP",
        R"DP(abaabaabbbbb
abbabbbbbbab
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "3",
      "5",
      "0",
      "3",
      "6",
      "3",
      "1",
      "4",
      "4",
      "4",
    ],
  },
  {
    name: "区间 DP（石子合并）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 石子合并（一排）：读入堆数 n 与每堆石子数 a[1..n]，求合并成一堆的最小总代价
    int n;
    cin >> n;
    vector<long long> s(n + 1, 0);             // 前缀和：区间 [l, r] 的石子总数 = s[r] - s[l-1]
    for(int i = 1; i <= n; i++){
        long long x;
        cin >> x;
        s[i] = s[i - 1] + x;
    }
    const long long INF = (1LL << 60);
    vector<vector<long long>> dp(n + 2, vector<long long>(n + 2, 0));
    for(int len = 2; len <= n; len++)          // 区间长度从小到大
        for(int l = 1; l + len - 1 <= n; l++){
            int r = l + len - 1;
            dp[l][r] = INF;
            for(int k = l; k < r; k++)         // 最后一步合并 [l, k] 与 [k+1, r]
                dp[l][r] = min(dp[l][r], dp[l][k] + dp[k + 1][r] + s[r] - s[l - 1]);
        }
    cout << dp[1][n] << endl;                  // n = 1 时为 0
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(4
1 3 5 2
)DP",
        R"DP(1
7
)DP",
        R"DP(2
5 8
)DP",
        R"DP(5
2 2 2 2 2
)DP",
        R"DP(4
1000000000 1000000000 1000000000 1000000000
)DP",
        R"DP(8
1 2 3 4 5 6 7 8
)DP",
        R"DP(10
10 32 5 38 3 24 47 39 4 8
)DP",
        R"DP(6
5 1 1 5 9 2
)DP",
        R"DP(3
0 0 0
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "22",
      "0",
      "13",
      "24",
      "8000000000",
      "102",
      "659",
      "55",
      "0",
    ],
  },
  {
    name: "状态压缩 DP（最短 Hamilton 路径）",
    code: `#include <bits/stdc++.h>
using namespace std;

const int MAXN = 20;                       // Hamilton 路径：n <= 20
int dp[1 << MAXN][MAXN];                   // dp[mask][i]：经过的点集 mask、停在 i 的最短路（约 80 MB）
const int INF = 0x3f3f3f3f;

void run(){
    // 最短 Hamilton 路径：先读 n（1 <= n <= 20）与 n×n 距离矩阵 w（0 下标），
    // 求从 0 出发、每个点恰好经过一次、最后停在 n-1 的最短路
    int n;
    cin >> n;
    int w[MAXN][MAXN];
    for(int i = 0; i < n; i++)
        for(int j = 0; j < n; j++) cin >> w[i][j];

    memset(dp, 0x3f, sizeof(dp));              // 相当于把所有状态初始化为 INF
    dp[1][0] = 0;                              // 起点 0 已访问（mask 第 0 位为 1）
    for(int mask = 1; mask < (1 << n); mask++)
        for(int i = 0; i < n; i++){
            if(!(mask >> i & 1) || dp[mask][i] == INF) continue;
            for(int j = 0; j < n; j++){
                if(mask >> j & 1) continue;    // j 已经走过
                int nmask = mask | (1 << j);
                dp[nmask][j] = min(dp[nmask][j], dp[mask][i] + w[i][j]);
            }
        }
    cout << dp[(1 << n) - 1][n - 1] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(5
0 2 4 5 1
2 0 6 5 3
4 6 0 8 3
5 5 8 0 5
1 3 3 5 0
)DP",
        R"DP(1
0
)DP",
        R"DP(2
0 7
7 0
)DP",
        R"DP(3
0 -1 5
-1 0 -2
5 -2 0
)DP",
        R"DP(4
0 1 1 1
1 0 1 1
1 1 0 1
1 1 1 0
)DP",
        R"DP(6
0 19 8 20 9 18
19 0 11 5 7 15
8 11 0 18 7 12
20 5 18 0 10 6
9 7 7 10 0 17
18 15 12 6 17 0
)DP",
        R"DP(8
0 19 39 50 0 38 33 26
19 0 29 24 34 11 49 23
39 29 0 45 47 10 30 6
50 24 45 0 48 25 26 34
0 34 47 48 0 38 19 24
38 11 10 25 38 0 30 31
33 49 30 26 19 30 0 3
26 23 6 34 24 31 3 0
)DP",
        R"DP(10
0 69 86 20 36 40 75 30 87 82
69 0 22 37 58 96 32 64 58 53
86 22 0 24 91 9 11 92 73 40
20 37 24 0 0 56 78 50 1 91
36 58 91 0 0 90 45 68 13 95
40 96 9 56 90 0 89 95 45 11
75 32 11 78 45 89 0 38 65 20
30 64 92 50 68 95 38 0 37 23
87 58 73 1 13 45 65 37 0 67
82 53 40 91 95 11 20 23 67 0
)DP",
        R"DP(20
0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19
1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18
2 1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17
3 2 1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16
4 3 2 1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15
5 4 3 2 1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14
6 5 4 3 2 1 0 1 2 3 4 5 6 7 8 9 10 11 12 13
7 6 5 4 3 2 1 0 1 2 3 4 5 6 7 8 9 10 11 12
8 7 6 5 4 3 2 1 0 1 2 3 4 5 6 7 8 9 10 11
9 8 7 6 5 4 3 2 1 0 1 2 3 4 5 6 7 8 9 10
10 9 8 7 6 5 4 3 2 1 0 1 2 3 4 5 6 7 8 9
11 10 9 8 7 6 5 4 3 2 1 0 1 2 3 4 5 6 7 8
12 11 10 9 8 7 6 5 4 3 2 1 0 1 2 3 4 5 6 7
13 12 11 10 9 8 7 6 5 4 3 2 1 0 1 2 3 4 5 6
14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 1 2 3 4 5
15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 1 2 3 4
16 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 1 2 3
17 16 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 1 2
18 17 16 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0 1
19 18 17 16 15 14 13 12 11 10 9 8 7 6 5 4 3 2 1 0
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "18",
      "0",
      "7",
      "-3",
      "3",
      "33",
      "96",
      "180",
      "19",
    ],
  },
  {
    name: "树形 DP（没有上司的舞会）",
    code: `#include <bits/stdc++.h>
using namespace std;

const int MAXN = 6010;                     // 人数上限（没有上司的舞会：N <= 6000）
vector<int> child[MAXN];
long long f[MAXN][2];                      // f[u][0]：u 不参加；f[u][1]：u 参加
int happy[MAXN];

void tree_dp(int u){
    f[u][0] = 0;
    f[u][1] = happy[u];
    for(int v : child[u]){
        tree_dp(v);
        f[u][0] += max(f[v][0], f[v][1]);  // u 不参加：v 可参加可不参加
        f[u][1] += f[v][0];                // u 参加：v 不能参加
    }
}

void run(){
    // 没有上司的舞会：读入人数 n 和每人的快乐值 happy[1..n]，
    // 再读 n-1 行 l k 表示 k 是 l 的直接上司；输出最大快乐值之和
    int n;
    cin >> n;
    for(int i = 1; i <= n; i++) cin >> happy[i];
    vector<bool> has_boss(n + 1, false);
    for(int i = 0; i < n - 1; i++){
        int l, k;
        cin >> l >> k;
        child[k].push_back(l);
        has_boss[l] = true;
    }
    int root = 1;                              // 没有上司的点就是根
    for(int i = 1; i <= n; i++)
        if(!has_boss[i]){ root = i; break; }
    tree_dp(root);
    cout << max(f[root][0], f[root][1]) << endl;
}

void reset_state(){
    for(int i = 0; i < MAXN; i++) child[i].clear();   // 同一程序内跑多组场景，清空全局邻接表
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(7
1
1
1
1
1
1
1
1 3
2 3
6 4
7 4
4 5
3 5
)DP",
        R"DP(1
10
)DP",
        R"DP(1
-5
)DP",
        R"DP(3
1
2
3
2 1
3 2
)DP",
        R"DP(3
-1
5
-2
2 1
3 2
)DP",
        R"DP(6
100
10
10
10
10
10
2 1
3 1
4 1
5 1
6 1
)DP",
        R"DP(6
20
10
10
10
10
10
2 1
3 1
4 1
5 1
6 1
)DP",
        R"DP(5
-1
-2
-3
-4
-5
2 1
3 2
4 3
5 4
)DP",
        R"DP(10
18
6
16
10
-2
-1
2
18
10
10
6 10
9 3
8 7
1 10
5 8
2 10
4 1
3 6
7 1
)DP",
        R"DP(12
-3
-5
2
-4
19
-4
9
24
1
20
4
-5
2 3
5 1
1 12
11 12
9 12
3 7
10 12
12 6
7 4
6 3
8 3
)DP",
    };
    for(const string& tc : tests){
        reset_state();
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "5",
      "10",
      "0",
      "4",
      "5",
      "100",
      "50",
      "0",
      "58",
      "77",
    ],
  },
  {
    name: "数位 DP（相邻位不同）",
    code: `#include <bits/stdc++.h>
using namespace std;

string digs;                               // n 的十进制各位（高位在前）
long long memo[20][11][2];                 // pos、上一位数字（10 表示还没开始）、started
bool vis[20][11][2];

long long digit_dp(int pos, int last, bool started, bool tight){
    if(pos == (int)digs.size()) return 1;              // 构造出了一个合法的数（0 也算）
    if(!tight && vis[pos][last][started]) return memo[pos][last][started];
    int up = tight ? digs[pos] - '0' : 9;
    long long ans = 0;
    for(int d = 0; d <= up; d++){
        if(!started && d == 0)                          // 仍是前导零
            ans += digit_dp(pos + 1, 10, false, tight && d == up);
        else if(!started || d != last)                  // 第一位数字，或与上一位不同
            ans += digit_dp(pos + 1, d, true, tight && d == up);
    }
    if(!tight){ vis[pos][last][started] = true; memo[pos][last][started] = ans; }
    return ans;
}

void run(){
    // 数位 DP：读入 n（十进制字符串），统计 0~n 中相邻两位数字不同的数有多少个（0 计入）
    string n;
    cin >> n;
    digs = n;
    memset(vis, 0, sizeof(vis));
    cout << digit_dp(0, 10, false, true) << endl;   // 不含前导零；若不计 0，答案减 1
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(20
)DP",
        R"DP(0
)DP",
        R"DP(9
)DP",
        R"DP(10
)DP",
        R"DP(11
)DP",
        R"DP(100
)DP",
        R"DP(5
)DP",
        R"DP(12
)DP",
        R"DP(21
)DP",
        R"DP(22
)DP",
        R"DP(23
)DP",
        R"DP(1000000
)DP",
        R"DP(987654321098765432
)DP",
        R"DP(999999999999999999
)DP",
        R"DP(1000000000000000000
)DP",
        R"DP(123456789012345678
)DP",
        R"DP(111111111111111111
)DP",
        R"DP(9999999999999999999
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "20",
      "1",
      "10",
      "11",
      "11",
      "91",
      "6",
      "12",
      "21",
      "21",
      "22",
      "597871",
      "168595883794092154",
      "168856464709124011",
      "168856464709124011",
      "21107057647411611",
      "20614849600976731",
      "1519708182382116100",
    ],
  },
  {
    name: "单调队列优化 DP（最大子序和）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 最大子序和：读入 n、m（m >= 1）和 n 个整数，求长度不超过 m 的非空连续子段的最大和
    int n, m;
    cin >> n >> m;
    vector<long long> s(n + 1, 0);             // 前缀和
    for(int i = 1; i <= n; i++){
        long long x;
        cin >> x;
        s[i] = s[i - 1] + x;
    }
    vector<int> q(n + 1);                      // 手写单调队列：存下标，s[q[head..tail-1]] 递增
    int head = 0, tail = 0;
    q[tail++] = 0;
    long long ans = LLONG_MIN;
    for(int i = 1; i <= n; i++){
        while(head < tail && q[head] < i - m) head++;           // 去掉窗口 [i-m, i-1] 之外的下标
        ans = max(ans, s[i] - s[q[head]]);                      // 队首是窗口内最小的前缀和
        while(head < tail && s[q[tail - 1]] >= s[i]) tail--;    // 保持前缀和单调递增
        q[tail++] = i;
    }
    cout << ans << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(6 4
1 -3 5 1 -2 3
)DP",
        R"DP(1 1
-5
)DP",
        R"DP(5 2
-1 -2 -3 -4 -5
)DP",
        R"DP(5 10
2 -1 3 -5 4
)DP",
        R"DP(6 1
-2 5 -1 4 0 -3
)DP",
        R"DP(7 3
0 0 0 0 0 0 0
)DP",
        R"DP(5 3
1000000000000 1000000000000 1000000000000 1000000000000 1000000000000
)DP",
        R"DP(5 2
5 -100 5 -100 5
)DP",
        R"DP(1 1
7
)DP",
        R"DP(100 50
23 2 -37 34 -37 47 -24 -27 -29 -17 22 16 8 17 -29 -50 -46 22 -38 -35 9 3 -38 -49 -18 -34 -39 35 47 24 -3 14 -20 -46 42 -24 40 39 -12 15 32 -27 -34 31 -45 -28 37 -30 9 -24 2 -25 -43 16 19 15 -9 49 -44 32 -25 22 -23 49 2 -39 -38 -14 16 -25 -43 -8 -22 9 20 -20 -45 -17 -40 7 -49 5 -42 -28 21 -25 22 43 37 -35 18 19 -14 19 -2 -35 -35 -25 -5 -8
)DP",
        R"DP(50 7
-9 17 17 13 5 -19 5 4 -17 -7 -2 -20 1 11 -11 0 14 -20 -7 17 -19 -12 4 -17 18 -16 5 2 0 -2 14 11 4 6 0 1 -9 -8 19 -13 -9 -11 1 8 9 -14 13 -7 8 -18
)DP",
        R"DP(100 100
774 -641 38 -542 -176 -559 881 542 -432 335 55 -551 574 578 -391 -904 414 977 -536 748 947 -703 -907 375 300 857 -951 -503 268 -176 543 -582 968 -978 -294 705 218 -59 -715 -823 142 -836 -885 497 983 700 -229 -14 -353 -275 -222 589 469 -385 -431 96 444 611 874 679 103 -517 516 324 -71 -270 118 -602 199 645 -618 666 -667 -430 -459 310 -554 -553 -47 -869 594 -489 307 -624 296 85 -198 840 -147 524 551 -297 -410 -421 -947 896 832 -869 -632 923
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "7",
      "-5",
      "-1",
      "4",
      "5",
      "0",
      "3000000000000",
      "5",
      "7",
      "183",
      "52",
      "4526",
    ],
  },
  {
    name: "Manacher 最长回文子串",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // Manacher：读入字符串 s（不含空格），输出最长回文子串的长度，O(n)
    string s;
    cin >> s;
    string t = "^#";                           // 插入分隔符统一奇偶长度，两端放不同哨兵防越界
    for(char ch : s){ t += ch; t += '#'; }
    t += '$';
    int m = t.size();
    vector<int> d(m, 0);                       // d[i]：以 t[i] 为中心的回文半径（不含中心）
    int l = 0, r = 0;                          // 当前右端点最靠右的回文区间 [l, r]
    int ans = 0;
    for(int i = 1; i < m - 1; i++){
        d[i] = (i <= r) ? min(d[l + r - i], r - i + 1) : 1;   // 镜像回文半径，不能超过右边界
        while(t[i - d[i]] == t[i + d[i]]) d[i]++;             // 在已确定半径外继续扩展
        if(i + d[i] - 1 > r){ l = i - d[i] + 1; r = i + d[i] - 1; }
        ans = max(ans, d[i] - 1);              // 原串中的回文长度 = 半径 - 1
    }
    cout << ans << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(babad
)DP",
        R"DP(
)DP",
        R"DP(a
)DP",
        R"DP(aa
)DP",
        R"DP(abba
)DP",
        R"DP(abcda
)DP",
        R"DP(aaaaa
)DP",
        R"DP(cbbd
)DP",
        R"DP(forgeeksskeegfor
)DP",
        R"DP(abacdfgdcaba
)DP",
        R"DP(bcbababaaccbaaabcabcbacaaacbcaabbbababaabbcccccaac
)DP",
        R"DP(bbbbaaaabbabaabaaabaababbbabbababaababbbbaaabbababbbabbbaaaaababbababbbabaaabbbbbaabbbaaaaabababbbab
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "3",
      "0",
      "1",
      "2",
      "4",
      "1",
      "5",
      "2",
      "10",
      "3",
      "7",
      "17",
    ],
  },
  {
    name: "AC 自动机（Trie + fail）",
    code: `#include <bits/stdc++.h>
using namespace std;

struct AhoCorasick {
    vector<array<int, 26>> nxt;            // Trie 转移（build 后补全为自动机转移）
    vector<int> fail, cnt, order;          // fail 指针、经过次数、BFS 序
    AhoCorasick(){
        nxt.push_back(array<int, 26>{});   // 根节点 0
        fail.push_back(0);
        cnt.push_back(0);
    }
    int new_node(){
        nxt.push_back(array<int, 26>{});
        fail.push_back(0);
        cnt.push_back(0);
        return (int)nxt.size() - 1;
    }
    int insert(const string& s){
        int u = 0;
        for(char ch : s){
            int c = ch - 'a';
            if(!nxt[u][c]) nxt[u][c] = new_node();
            u = nxt[u][c];
        }
        return u;                          // 模式串结尾状态
    }
    void build(){
        queue<int> q;
        order.clear();
        for(int c = 0; c < 26; c++)
            if(nxt[0][c]) q.push(nxt[0][c]);       // 根的孩子 fail = 0
        while(!q.empty()){
            int u = q.front(); q.pop();
            order.push_back(u);
            for(int c = 0; c < 26; c++){
                int v = nxt[u][c];
                if(v){
                    fail[v] = nxt[fail[u]][c];     // 沿 fail 链找最长公共前后缀
                    q.push(v);
                } else {
                    nxt[u][c] = nxt[fail[u]][c];   // 失配时直接走 fail 的转移
                }
            }
        }
    }
    void match(const string& s){           // 文本串在自动机上走一遍并统计出现次数
        int u = 0;
        for(char ch : s){
            u = nxt[u][ch - 'a'];
            cnt[u]++;
        }
        for(int i = (int)order.size() - 1; i >= 0; i--){
            int v = order[i];
            cnt[fail[v]] += cnt[v];        // 逆 BFS 序：把次数累加到 fail 父亲
        }
    }
};

void run(){
    // AC 自动机（仅小写字母 a-z）：先读模式串个数 n 和 n 个模式串，再读 1 个文本串；
    // 输出每个模式串在文本中出现的次数（可重叠），按输入顺序每行一个
    int n;
    cin >> n;
    AhoCorasick ac;
    vector<int> end(n);
    for(int i = 0; i < n; i++){
        string p;
        cin >> p;
        end[i] = ac.insert(p);                  // 记录每个模式串的结尾节点
    }
    ac.build();
    string text;
    cin >> text;
    ac.match(text);                             // 统计所有状态经过次数并沿 fail 树累加
    for(int i = 0; i < n; i++) cout << ac.cnt[end[i]] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(5
a
aa
aaa
ab
ba
aaaaa
)DP",
        R"DP(7
a
ab
bab
bc
bca
c
caa
abcbabcaa
)DP",
        R"DP(3
ab
ab
b
abab
)DP",
        R"DP(3
abcd
bc
a
abc
)DP",
        R"DP(2
z
a
z
)DP",
        R"DP(4
he
she
his
hers
ushers
)DP",
        R"DP(1
a
)DP",
        R"DP(5
a
aa
aaa
aaaa
aaaaa
aaaaaaaaaa
)DP",
        R"DP(200
dc
abaabcdb
accc
cbaccca
ddadd
dba
ddc
dbddd
b
ccccaa
dd
caa
dadacbc
baaaaa
cbac
cbabad
cac
acbdbdcc
cbdbbdd
cdba
bcbacc
acbcabd
aacaadaa
dac
ddd
dd
bbdbbd
aad
c
cdadac
aadbbbd
cbdacccd
d
dbca
dac
abaccd
dbdcc
dacbdbc
ab
ccd
cdacba
bbcccd
c
c
b
aaa
cbbcdcad
cca
cccbdcd
abaadd
b
abbaccb
b
adcacdac
a
abcddcd
ddaad
bbcbcbbd
dd
ad
c
daa
a
d
bbaccadd
bacacdc
a
c
cdcaa
bbbdccab
da
cc
acbddba
cccb
abacddd
dccbddb
dcdbd
ddccc
ccda
adb
bdbb
b
cbbda
bbcbca
bdcdcccc
db
cabaa
add
cacbcdca
cb
badcbada
cccdcd
dbcbc
dccacd
bacbca
ccdddd
bccc
ddacab
badbd
dcddbabd
badcdccb
a
d
cdc
a
d
d
adcc
cacd
cccadd
ddca
d
bbdbbadb
c
cadd
c
dcaa
ddbaca
d
bbaacdbc
aa
b
ad
dbbdbcd
bccbdd
badbbbc
b
cacbab
d
acacbacb
abbadd
bc
acdabac
bdaccb
ccbcddb
ca
adadbcd
abdacddd
abcbac
cdccdbd
ada
cbbcbdda
cdcbc
dddca
dbaabacc
c
cc
bba
cabba
db
c
cbabc
aacddda
bbddca
cbbac
dcc
abac
cbbddac
c
dbddb
b
babd
babbbac
cadbca
daadd
bccbcbbc
cdccaa
b
cdba
ddaaadd
bbacbbcd
bbd
daabdc
cca
bc
abcccacb
a
ba
babcabd
a
c
cac
bcdcdacc
bcbcacc
b
aadaa
dac
d
cdcacdaa
dbddadac
dbdcbda
acabbc
caa
cb
b
bcbbacdd
bcca
cdaddad
b
abcab
acdbcdcbdbaabbbdadacdcaadbaaddacaacbabdbaabddbadabcaaddccdcbddbcdaaaccbbadcbccacbcabcccbccdadbccadaaddddcdbacdbdcadbcbbbddcbbdbbadaacbcccbadcaddbbcdaaacbcbcdcccdccbaadadaccdbdbbbadbaaaddcddbcadbdccacdcbbabaccdaadccddbabdbcdcccdaabdacbabdadabbdbccdcabcababdcdabbadadaddcdcadabdddbabaaaadbabbdcabdcaaaddaccbaacdadbaccccdcabacabbdbacbacdcddbcdddcadbbdbbddcdbacddcacdaaddbbbcdaaaaabdccabaacabccabcacadaddcddddaadbddaaddaddbaadccaabddbbddbaabdcaaadccabcacbccdcaddccbcaccadbaacdbccbbcbbcbbbdcdddbcdadccdbcc
)DP",
        R"DP(0
abc
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "5",
      "4",
      "3",
      "0",
      "0",
      "4",
      "2",
      "1",
      "2",
      "1",
      "2",
      "1",
      "2",
      "2",
      "2",
      "0",
      "1",
      "1",
      "1",
      "0",
      "1",
      "1",
      "0",
      "1",
      "0",
      "10",
      "9",
      "8",
      "7",
      "6",
      "36",
      "0",
      "1",
      "0",
      "1",
      "15",
      "10",
      "0",
      "111",
      "0",
      "34",
      "6",
      "0",
      "0",
      "1",
      "0",
      "6",
      "0",
      "0",
      "2",
      "0",
      "0",
      "0",
      "5",
      "7",
      "34",
      "1",
      "14",
      "124",
      "0",
      "0",
      "0",
      "136",
      "1",
      "5",
      "1",
      "1",
      "0",
      "27",
      "11",
      "0",
      "0",
      "124",
      "124",
      "111",
      "10",
      "0",
      "8",
      "0",
      "0",
      "111",
      "0",
      "111",
      "0",
      "129",
      "0",
      "2",
      "0",
      "34",
      "39",
      "124",
      "10",
      "129",
      "136",
      "0",
      "0",
      "129",
      "124",
      "1",
      "0",
      "29",
      "33",
      "0",
      "2",
      "0",
      "0",
      "0",
      "0",
      "3",
      "10",
      "3",
      "111",
      "0",
      "0",
      "0",
      "37",
      "1",
      "12",
      "0",
      "23",
      "0",
      "0",
      "0",
      "1",
      "0",
      "0",
      "2",
      "0",
      "0",
      "0",
      "0",
      "129",
      "136",
      "12",
      "129",
      "136",
      "136",
      "4",
      "2",
      "0",
      "2",
      "136",
      "0",
      "124",
      "2",
      "124",
      "3",
      "0",
      "136",
      "0",
      "37",
      "111",
      "39",
      "0",
      "0",
      "0",
      "111",
      "0",
      "136",
      "0",
      "0",
      "29",
      "0",
      "0",
      "0",
      "31",
      "0",
      "0",
      "0",
      "0",
      "11",
      "0",
      "0",
      "1",
      "0",
      "124",
      "33",
      "5",
      "0",
      "37",
      "124",
      "0",
      "0",
      "0",
      "0",
      "11",
      "2",
      "0",
      "124",
      "0",
      "111",
      "4",
      "0",
      "0",
      "3",
      "0",
      "0",
      "111",
      "2",
      "0",
      "0",
      "10",
      "0",
      "8",
      "29",
      "0",
      "129",
      "31",
      "0",
      "129",
      "124",
      "6",
      "0",
      "0",
      "111",
      "0",
      "5",
      "136",
      "0",
      "0",
      "0",
      "0",
      "6",
      "23",
      "111",
      "0",
      "3",
      "0",
      "111",
      "1",
    ],
  },
  {
    name: "贪心区间选点 / 最大不相交区间",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 区间选点 / 最大不相交区间：读入 n 与 n 个闭区间 [l, r]，输出最少选点数（= 最多不相交区间数）
    int n;
    cin >> n;
    vector<pair<int, int>> seg(n);
    for(int i = 0; i < n; i++) cin >> seg[i].first >> seg[i].second;
    sort(seg.begin(), seg.end(), [](const pair<int, int>& a, const pair<int, int>& b){
        if(a.second != b.second) return a.second < b.second;   // 按右端点升序
        return a.first > b.first;
    });
    int ans = 0;
    long long last = LLONG_MIN;                 // 上一次选的点 / 上一个选中区间的右端点
    for(auto& p : seg){
        if(p.first > last){                     // 当前区间没被 last 覆盖，必须新选
            ans++;
            last = p.second;                    // 选在右端点，留给后面的空间最多
        }
    }
    cout << ans << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(3
-1 1
2 4
3 5
)DP",
        R"DP(0
)DP",
        R"DP(4
1 10
2 9
3 8
4 7
)DP",
        R"DP(3
1 2
3 4
5 6
)DP",
        R"DP(3
1 2
2 3
3 4
)DP",
        R"DP(4
-10 -5
-6 -2
-4 0
1 3
)DP",
        R"DP(4
1 3
1 3
2 2
3 3
)DP",
        R"DP(3
0 0
0 0
0 0
)DP",
        R"DP(10
-1 4
-2 5
-5 -3
-2 1
-2 0
-4 4
-4 -3
2 3
-1 1
-3 3
)DP",
        R"DP(7
-6 -1
-4 8
0 5
-2 -1
-3 8
1 5
3 7
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "2",
      "0",
      "1",
      "3",
      "2",
      "3",
      "2",
      "1",
      "3",
      "2",
    ],
  },
  {
    name: "贪心合并果子（Huffman）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 合并果子（Huffman）：读入 n 与 n 堆果子的数量，每次合并最小的两堆，输出最小总代价
    int n;
    cin >> n;
    priority_queue<long long, vector<long long>, greater<long long>> pq;
    for(int i = 0; i < n; i++){
        long long x;
        cin >> x;
        pq.push(x);
    }
    long long ans = 0;
    while(pq.size() > 1){
        long long a = pq.top(); pq.pop();
        long long b = pq.top(); pq.pop();
        ans += a + b;                           // 本次合并的代价
        pq.push(a + b);                         // 合并后的新堆放回堆中
    }
    cout << ans << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(5
1 2 9 10 15
)DP",
        R"DP(0
)DP",
        R"DP(1
9
)DP",
        R"DP(2
5 7
)DP",
        R"DP(6
3 3 3 3 3 3
)DP",
        R"DP(4
-5 -1 2 10
)DP",
        R"DP(6
1000000000 1000000000 1000000000 1000000000 1000000000 1000000000
)DP",
        R"DP(8
1 1 1 1 1 1 1 1
)DP",
        R"DP(8
53 47 44 28 55 70 12 99
)DP",
        R"DP(50
715 142 564 153 709 85 490 440 656 262 307 115 167 214 907 613 91 212 360 661 625 72 530 40 803 346 528 515 921 57 94 609 176 996 525 680 983 955 144 170 766 725 667 955 469 229 118 487 1000 613
)DP",
        R"DP(3
0 0 0
)DP",
        R"DP(7
2 2 2 2 2 2 2
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "74",
      "0",
      "0",
      "12",
      "48",
      "-4",
      "16000000000",
      "24",
      "1165",
      "126935",
      "0",
      "40",
    ],
  },
  {
    name: "斜率优化 DP（任务安排）",
    code: `#include <bits/stdc++.h>
using namespace std;

void run(){
    // 斜率优化 DP（任务安排）：读入任务数 n、开机时间 S，再读 n 行 T[i] C[i]（均为正数）
    int n;
    long long S;
    cin >> n >> S;
    vector<long long> st(n + 1, 0), sc(n + 1, 0);
    for(int i = 1; i <= n; i++){
        long long t, c;
        cin >> t >> c;
        st[i] = st[i - 1] + t;
        sc[i] = sc[i - 1] + c;
    }
    vector<long long> f(n + 1, 0);
    vector<int> q(n + 1);                       // 凸壳：直线 y = -sc[j] * x + f[j]
    int head = 0, tail = 0;
    q[tail++] = 0;                              // 初始直线 j = 0
    auto val = [&](int j, long long x) -> __int128 {
        return (__int128)(-sc[j]) * x + f[j];
    };
    for(int i = 1; i <= n; i++){
        long long x = st[i] + S;
        while(head + 1 < tail && val(q[head + 1], x) <= val(q[head], x)) head++;   // 查询：x 递增，队首出队
        int j = q[head];
        f[i] = f[j] + st[i] * (sc[i] - sc[j]) + S * (sc[n] - sc[j]);               // 费用提前计算
        // 插入直线 i：若交点 (a,b) >= (b,i)，则 b 永远不优，弹掉
        while(head + 1 < tail &&
              (__int128)(f[q[tail - 1]] - f[q[tail - 2]]) * (sc[i] - sc[q[tail - 1]]) >=
              (__int128)(f[i] - f[q[tail - 1]]) * (sc[q[tail - 1]] - sc[q[tail - 2]])) tail--;
        q[tail++] = i;
    }
    cout << f[n] << endl;
}

int main(){
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    vector<string> tests = {
        R"DP(1 1
1 1
)DP",
        R"DP(2 1
1 1
1 1
)DP",
        R"DP(0 5
)DP",
        R"DP(3 0
3 1
1 2
2 3
)DP",
        R"DP(4 2
2 3
3 1
1 2
4 4
)DP",
        R"DP(20 50
3 1
7 7
9 9
1 10
8 4
10 5
5 7
5 6
7 5
2 2
6 6
10 8
3 3
1 7
1 5
5 4
10 6
4 5
2 1
9 5
)DP",
        R"DP(100 3
39 6
16 3
46 19
44 25
31 41
34 22
38 6
23 21
36 6
39 46
49 36
36 19
19 21
1 34
24 25
34 28
44 29
36 27
36 17
39 43
3 42
47 39
17 23
18 42
38 15
32 35
30 47
22 25
6 34
3 50
14 39
14 16
25 47
50 39
45 47
29 29
10 36
47 48
44 9
15 11
45 38
20 22
23 28
28 17
5 45
42 45
47 41
24 24
22 24
38 31
45 8
8 1
37 35
46 33
13 47
32 15
8 48
6 48
19 25
42 33
33 29
26 6
35 48
12 4
27 36
32 1
33 43
29 13
24 38
39 49
24 45
2 23
48 36
23 18
5 43
13 28
34 24
6 3
20 34
45 15
49 20
21 3
12 9
14 1
9 45
29 21
23 36
36 17
28 42
21 22
15 30
14 39
50 18
8 21
6 4
20 11
24 9
9 28
26 40
44 14
)DP",
        R"DP(10 10
1593 7826
7616 7572
1469 5625
1823 9360
526 8888
2349 4520
747 8986
8690 9887
9341 8955
9009 2882
)DP",
        R"DP(100 0
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
10000 10000
)DP",
        R"DP(10 7
5 10
1 1
9 2
2 9
8 3
3 8
7 4
4 7
6 5
10 6
)DP",
    };
    for(const string& tc : tests){
        istringstream in(tc);              // 把本组输入接到 cin
        streambuf* old = cin.rdbuf(in.rdbuf());
        run();                             // 实际执行上面的模板代码
        cin.rdbuf(old);
        cin.clear();
        cout.flush();
    }
    return 0;
}
`,
    expect: [
      "2",
      "6",
      "0",
      "29",
      "104",
      "15248",
      "4004768",
      "1269008797",
      "505000000000",
      "2522",
    ],
  },
];
