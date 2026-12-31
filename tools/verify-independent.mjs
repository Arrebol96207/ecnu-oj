// verify-independent.mjs — 独立实现验证：另写一份解法，检查 expected 输出本身对不对
//
// 为什么需要它：verify-full.ps1 是拿 ref-bin 里的参考实现去跑 tests —— 而 tests 的 expected
// 当初就是这份参考实现产出的。所以它只能证明「自洽」，不能证明「正确」。万一某题参考实现
// 写错，expected 就是错的，正确解法反而会被判 WA，而全套自检照样全绿。
//
// 这个脚本对部分题目「另写一份」算法（或直接暴力），与 expected 逐字比对：
//   · 一致   → expected 至少经过两种独立实现确认
//   · 不一致 → 要么 expected 错，要么独立实现错 —— 两种情况都必须人看一眼
//
// 用法：node tools/verify-independent.mjs        （需要 g++ 在 PATH 里）
// 新增题目：往 IMPLS 里加一条（id / why / cpp）即可。没覆盖的题目只影响覆盖率，不影响结果。
import fs from "fs";
import path from "path";
import os from "os";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// 临时目录必须**每次运行唯一**：原来是固定目录 + 启动时 cleanTmp() 整个删掉，
// 于是两个并发运行会互相毁掉对方（实测：A 丢了一个测试报 422/423，B 报「cannot open output file」，
// 两个都是假失败却看着像真问题）。改用 mkdtemp，只清自己那一份。
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "oj-independent-"));
function cleanTmp(){ try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} }
process.on("exit", cleanTmp);
process.on("SIGINT", function(){ cleanTmp(); process.exit(130); });
process.on("SIGTERM", function(){ cleanTmp(); process.exit(143); });

// 必须与判题器 server.js 的 compare 语义完全一致，否则会报「假不一致」：
//   · \r\n 归一成 \n（C++ 的 endl 在 Windows 上就是 \r\n，而 expected 存的是 \n）
//   · 每行去掉行尾空格/Tab（判题器容忍行尾空白）
//   · 去掉末尾空行（判题器容忍文末空行）
// 实测踩过：多行输出的题全部报「不一致」，其实是这一条没做，程序本身是对的。
function normOut(s) {
  const lines = String(s).replace(/\r\n/g, "\n").split("\n").map(l => l.replace(/[ \t]+$/g, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines;
}
function sameOutput(a, b) {
  const x = normOut(a), y = normOut(b);
  return x.length === y.length && x.every((l, i) => l === y[i]);
}

const IMPLS = [
  {
    "id": "2020a4",
    "why": "直接按题面数 J/Q/K/A，不用 map",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){int n;if(!(cin>>n))return 0;long long ans=0;\nwhile(n--){string s;cin>>s;for(char c:s){if(c=='J')ans+=1;else if(c=='Q')ans+=2;else if(c=='K')ans+=3;else if(c=='A')ans+=4;}}\ncout<<ans<<endl;return 0;}"
  },
  {
    "id": "2022-3",
    "why": "stable_sort + 自定义比较（位数降序、数值升序）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint digits(long long x){x=llabs(x);int d=0;do{d++;x/=10;}while(x);return d;}\nint main(){vector<long long> v;long long x;while(cin>>x)v.push_back(x);\nstable_sort(v.begin(),v.end(),[](long long a,long long b){int da=digits(a),db=digits(b);if(da!=db)return da>db;return a<b;});\nfor(size_t i=0;i<v.size();i++){if(i)cout<<\" \";cout<<v[i];}cout<<endl;return 0;}"
  },
  {
    "id": "2022-6",
    "why": "先取两位再决定是否异或（题面直译）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long x;int i,j;if(!(cin>>x>>i>>j))return 0;\nint bi=(x>>i)&1,bj=(x>>j)&1; if(bi!=bj){x^=(1LL<<i); x^=(1LL<<j);} cout<<x<<endl;return 0;}"
  },
  {
    "id": "2020b5",
    "why": "同上（2020b5 与 2022-6 是同一类题）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long x;int i,j;if(!(cin>>x>>i>>j))return 0;\nint bi=(x>>i)&1,bj=(x>>j)&1; if(bi!=bj){x^=(1LL<<i); x^=(1LL<<j);} cout<<x<<endl;return 0;}"
  },
  {
    "id": "2022-5",
    "why": "标准贪心查表（不看参考实现写的）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){int n;if(!(cin>>n))return 0;\nint val[]={1000,900,500,400,100,90,50,40,10,9,5,4,1};\nstring sym[]={\"M\",\"CM\",\"D\",\"CD\",\"C\",\"XC\",\"L\",\"XL\",\"X\",\"IX\",\"V\",\"IV\",\"I\"};\nstring r;for(int k=0;k<13;k++){while(n>=val[k]){r+=sym[k];n-=val[k];}}cout<<r<<endl;return 0;}"
  },
  {
    "id": "2022-4",
    "why": "完全暴力：n*m 个乘积全排序取第 K 大（另一份实现是二分答案）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long n,m,K; if(!(cin>>n>>m>>K)) return 0;\nvector<long long> A(n),B(m);\nfor(auto&x:A) cin>>x; for(auto&x:B) cin>>x;\nvector<long long> P; P.reserve(n*m);\nfor(auto a:A) for(auto b:B) P.push_back(a*b);\nsort(P.begin(), P.end(), greater<long long>());\ncout << P[K-1] << endl;\nreturn 0;}"
  },
  {
    "id": "2020a3",
    "why": "排序后对每个 a[i] 二分查找 a[i]+x 的个数（与参考的排序+二分同类）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long n,x; if(!(cin>>n>>x)) return 0;\nvector<long long> a(n); for(auto&v:a) cin>>v; sort(a.begin(),a.end());\nlong long c=0; for(long long i=0;i<n;i++){ long long need=a[i]+x;\n c += upper_bound(a.begin(),a.end(),need) - lower_bound(a.begin(),a.end(),need); }\ncout<<c<<endl; return 0;}"
  },
  {
    "id": "2020b3",
    "why": "直接循环「n += 反数」并数次数（量级 1e6，整数足够）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nlong long rev(long long v){ long long r=0; while(v>0){ r=r*10+v%10; v/=10; } return r; }\nbool pal(long long v){ return v==rev(v); }\nint main(){ long long n; if(!(cin>>n)) return 0; int k=0;\nwhile(!pal(n)){ n = n + rev(n); k++; }\ncout<<k<<\" \"<<n<<endl; return 0;}"
  },
  {
    "id": "2025-4",
    "why": "一次扫描数连续 +1 的长度（参考是双指针）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){int n; if(!(cin>>n)) return 0;\nvector<long long> a(n); for(auto&v:a) cin>>v;\nint best=1, cur=1; for(int i=1;i<n;i++){ if(a[i]==a[i-1]+1) cur++; else cur=1; if(cur>best) best=cur; }\ncout<<best<<endl; return 0;}"
  },
  {
    "id": "2025-6",
    "why": "按题面逐字实现：找出中间那个（或两个）1 的位置再拆三段",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nlong long val(const string& s){ if(s.empty()) return 0; long long r=0; for(char c:s) r=r*2+(c-48); return r; }\nint main(){ int T; if(!(cin>>T)) return 0; while(T--){ unsigned long long x; cin>>x;\n if(x<=1){ cout<<x<<endl; continue; }\n string b; unsigned long long t=x; while(t){ b += char(48 + (t&1)); t>>=1; } reverse(b.begin(), b.end());\n vector<int> ones; for(int i=0;i<(int)b.size();i++) if(b[i]==49) ones.push_back(i);\n int cnt=ones.size(); string s1,s2,s3;\n if(cnt%2==1){ int p=ones[cnt/2]; s1=b.substr(0,p); s2=b.substr(p,1); s3=b.substr(p+1); }\n else { int L=ones[cnt/2-1], R=ones[cnt/2]; s1=b.substr(0,L+1); s2=b.substr(L+1,R-L-1); s3=b.substr(R); }\n cout << (x + (unsigned long long)val(s1) + (unsigned long long)val(s2) + (unsigned long long)val(s3)) << endl; } return 0;}"
  },
  {
    "id": "2021-6",
    "why": "每次查询直接拷贝子区间排序取中位数再求和（参考同为排序+前缀和）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){int N; if(!(cin>>N)) return 0;\nvector<long long> a(N); for(auto&v:a) cin>>v;\nint Q; cin>>Q; while(Q--){ int l,r; cin>>l>>r; l--; r--;\n vector<long long> seg(a.begin()+l, a.begin()+r+1); sort(seg.begin(), seg.end());\n long long med = seg[seg.size()/2]; long long cost = 0;\n for(long long v : seg) cost += llabs(v - med);\n cout<<cost<<endl; } return 0;}"
  },
  {
    "id": "2023-3",
    "why": "大数字符串比较器（按数值比，不转浮点）后 stable_sort",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nstring strip0(string s){ size_t i=0; while(i+1<s.size() && s[i]==48) i++; return s.substr(i); }\nint cmpNum(const string& a, const string& b){\n bool na = a.size() && a[0]==45, nb = b.size() && b[0]==45;\n if(na != nb) return na ? -1 : 1;\n string x = na ? a.substr(1) : a, y = nb ? b.substr(1) : b;\n string xi=x, xf, yi=y, yf; size_t p=x.find(46); if(p!=string::npos){ xi=x.substr(0,p); xf=x.substr(p+1); }\n size_t q=y.find(46); if(q!=string::npos){ yi=y.substr(0,q); yf=y.substr(q+1); }\n xi=strip0(xi); yi=strip0(yi); int r=0;\n if(xi.size()!=yi.size()) r = xi.size()<yi.size() ? -1 : 1;\n else if(xi!=yi) r = xi<yi ? -1 : 1;\n else { size_t n=max(xf.size(), yf.size());\n   for(size_t i=0;i<n;i++){ char cx = i<xf.size()?xf[i]:48, cy = i<yf.size()?yf[i]:48;\n     if(cx!=cy){ r = cx<cy ? -1 : 1; break; } } }\n return na ? -r : r; }\nint main(){ int n; if(!(cin>>n)) return 0; vector<string> v(n); for(auto&s:v) cin>>s;\nstable_sort(v.begin(), v.end(), [](const string&a, const string&b){ return cmpNum(a,b) < 0; });\nfor(auto&s:v) cout<<s<<endl; return 0;}"
  },
  {
    "id": "2020a2",
    "why": "从左到右扫，遇到没被照到的位置就在 i+K 放灯（参考可能用区间合并）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long N,M,K;\nwhile(cin>>N>>M>>K){ vector<long long> L(M); for(auto&v:L) cin>>v;\n  vector<char> lit(N+2,0);\n  for(long long p : L) for(long long q=max(1LL,p-K); q<=min(N,p+K); q++) lit[q]=1;\n  long long cnt=0;\n  for(long long i=1;i<=N;i++) if(!lit[i]){ cnt++; for(long long q=i;q<=min(N,i+2*K);q++) lit[q]=1; }\n  cout<<cnt<<endl; } return 0;}"
  },
  {
    "id": "2020a5",
    "why": "30 的倍数 ⟺ 有 0 且数字和能被 3 整除；再降序排、把 0 放末尾",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ string s; if(!(cin>>s)) return 0;\n int sum=0, zeros=0; for(char c:s){ sum+=c-48; if(c==48) zeros++; }\n if(zeros==(int)s.size()){ cout<<0<<endl; return 0; }\n if(zeros==0 || sum%3!=0){ cout<<-1<<endl; return 0; }\n sort(s.begin(), s.end(), greater<char>());\n string out; int used=0;\n for(char c:s){ if(c==48 && !used){ used=1; continue; } out+=c; }\n out += char(48);\n cout<<out<<endl; return 0;}"
  },
  {
    "id": "2020b1",
    "why": "每个前车给上界 v ≤ v_i·d/(d−k_i)，取最小（按题面几何关系推的）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ double d; if(!(cin>>d)) return 0; int n; cin>>n;\n double best = 1e18;\n for(int i=0;i<n;i++){ double k,v; cin>>k>>v;\n  if(d-k <= 0) continue;\n  double lim = v * d / (d - k);\n  if(lim < best) best = lim; }\n printf(\"%.6f\\n\", best); return 0;}"
  },
  {
    "id": "2023-2",
    "why": "直接按 Collatz 规则数步数",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ unsigned long long x; if(!(cin>>x)) return 0;\n int c=0; while(x!=1){ if(x&1ULL) x = 3*x+1; else x >>= 1; c++; }\n cout<<c<<endl; return 0;}"
  },
  {
    "id": "2024-1",
    "why": "单调栈求左侧第一个更大值，再直接沿链走（与参考同一思路）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int n; if(!(cin>>n)) return 0;\n vector<int> p(n+1); for(int i=1;i<=n;i++) cin>>p[i];\n vector<int> g(n+1,0); stack<int> st;\n for(int i=1;i<=n;i++){ while(!st.empty() && p[st.top()] <= p[i]) st.pop(); g[i] = st.empty()?0:st.top(); st.push(i); }\n int q; cin>>q; while(q--){ int x,y; cin>>x>>y;\n  if(x<y){ cout<<\"Yes\"<<endl; continue; }\n  int cur=x; bool ok=false; int guard=0;\n  while(cur!=0 && guard++<=n){ if(cur==y){ ok=true; break; } cur=g[cur]; }\n  cout<<(ok?\"Yes\":\"No\")<<endl; } return 0;}"
  },
  {
    "id": "2025-5",
    "why": "按题面递归定义逐条实现（32 位定长串）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nbool isPal(const string& s){ string t=s; reverse(t.begin(),t.end()); return s==t; }\nint f(const string& s){\n if(s.size()<2) return 0;\n if(!isPal(s)) return 0;\n if(s.size()%2==1 || s.size()/2 < 2) return 1;\n size_t h=s.size()/2; string a=s.substr(0,h), b=s.substr(h);\n int fa=f(a), fb=f(b);\n if(fa>0 && fa==fb) return fa+1;\n return 1; }\nint main(){ int T; if(!(cin>>T)) return 0; while(T--){ unsigned long long x; cin>>x;\n string b(32,48); for(int i=31;i>=0;i--){ if((x>>i)&1ULL) b[31-i]=49; }\n cout<<f(b)<<endl; } return 0;}"
  },
  {
    "id": "2020a1",
    "why": "逐段扫非下降段，取段尾−段首的最大值（题面直译）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long n;\nwhile(cin>>n){ vector<long long> p(n); for(auto&v:p) cin>>v;\n long long best=0, i=0;\n while(i<n){ long long j=i; while(j+1<n && p[j+1]>=p[j]) j++;\n  if(j>i){ long long d=p[j]-p[i]; if(d>best) best=d; }\n  i = (j>i ? j : i+1); }\n cout<<best<<endl; } return 0;}"
  },
  {
    "id": "2020b2",
    "why": "每次查询直接数两段的字母个数再比（参考可能用前缀和）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ string s; if(!(cin>>s)) return 0;\n int Q; cin>>Q; while(Q--){ int A,B,C,D; cin>>A>>B>>C>>D;\n int ca[26]={0}, cb[26]={0};\n for(int i=A-1;i<=B-1;i++) ca[s[i]-97]++;\n for(int i=C-1;i<=D-1;i++) cb[s[i]-97]++;\n bool ok=true; for(int k=0;k<26;k++) if(ca[k]!=cb[k]){ ok=false; break; }\n cout<<(ok?\"DA\":\"NE\")<<endl; } return 0;}"
  },
  {
    "id": "2020b4",
    "why": "排序后枚举「最大半径那个圆柱」，其余取后缀里 2·r·h 最大的 k−1 个",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long n,k; if(!(cin>>n>>k)) return 0;\n vector<pair<long long,long long>> c(n);\n for(auto&v:c) cin>>v.first>>v.second;\n sort(c.begin(), c.end(), [](const pair<long long,long long>&a, const pair<long long,long long>&b){ return a.first>b.first; });\n long long best=0;\n for(long long j=0;j<n;j++){ if(n-j<k) break;\n  long long score = 2*c[j].first*c[j].second + c[j].first*c[j].first;\n  vector<long long> rest;\n  for(long long i=j+1;i<n;i++) rest.push_back(2*c[i].first*c[i].second);\n  sort(rest.begin(), rest.end(), greater<long long>());\n  for(long long t=0;t<k-1 && t<(long long)rest.size();t++) score += rest[t];\n  if(k-1 <= (long long)rest.size() && score>best) best=score; }\n cout<<best<<endl; return 0;}"
  },
  {
    "id": "2021-1",
    "why": "可达和用布尔数组 DP（偏移 Σw），与参考做法无关",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int t; if(!(cin>>t)) return 0;\n while(t--){ int n; cin>>n; vector<int> w(n); long long S=0; for(auto&v:w){ cin>>v; S+=v; }\n  vector<char> can(2*S+1, 0); can[S]=1;\n  for(int x : w){ vector<char> nx=can;\n   for(long long s=0;s<=2*S;s++) if(can[s]){ nx[s+x]=1; nx[s-x]=1; }\n   can=nx; }\n  int q; cin>>q; string out;\n  while(q--){ long long tar; cin>>tar;\n   bool ok = (tar>0 && tar<=S && can[S+tar]);\n   out += (ok ? 49 : 48); }\n  cout<<out<<endl; } return 0;}"
  },
  {
    "id": "2022-1",
    "why": "排序 + 二分（与 2020a3 同题，参考的排序+二分也采用同一方向）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long n,x; if(!(cin>>n>>x)) return 0;\nvector<long long> a(n); for(auto&v:a) cin>>v; sort(a.begin(),a.end());\nlong long c=0; for(long long i=0;i<n;i++){ long long need=a[i]+x;\n c += upper_bound(a.begin(),a.end(),need) - lower_bound(a.begin(),a.end(),need); }\ncout<<c<<endl; return 0;}"
  },
  {
    "id": "2022-2",
    "why": "每次查询直接排序取中位数求和（与 2021-6 同题）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){int N; if(!(cin>>N)) return 0;\nvector<long long> a(N); for(auto&v:a) cin>>v;\nint Q; cin>>Q; while(Q--){ int l,r; cin>>l>>r; l--; r--;\n vector<long long> seg(a.begin()+l, a.begin()+r+1); sort(seg.begin(), seg.end());\n long long med = seg[seg.size()/2]; long long cost = 0;\n for(long long v : seg) cost += llabs(v - med);\n cout<<cost<<endl; } return 0;}"
  },
  {
    "id": "2025-1",
    "why": "按题面表达式直算（score → Filter → 对角元乘积）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long n; if(!(cin>>n)) return 0;\nvector<long long> a(n); long long S=0; for(auto&v:a){ cin>>v; S+=v; }\nlong long score=0; for(long long v:a) if(v>0 && S%v==0 && v>score) score=v;\nlong long F=max(score,1LL); if(F>7) F=7;\nlong long m; cin>>m; long long det=1;\nfor(long long i=0;i<m;i++) for(long long j=0;j<m;j++){ long long x; cin>>x; if(i==j) det*=x; }\nfor(long long i=0;i<m;i++) det*=F;\ncout<<det<<endl; return 0;}"
  },
  {
    "id": "2023-1",
    "why": "筛素数 + 完全背包式计数（dp[s] += dp[s-p]）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ int n; if(!(cin>>n)) return 0;\nvector<char> isP(max(n,1)+1, 1); if(n>=0) isP[0]=0; if(n>=1) isP[1]=0;\nfor(int i=2;i*i<=n;i++) if(isP[i]) for(int j=i*i;j<=n;j+=i) isP[j]=0;\nvector<long long> dp(n+1,0); dp[0]=1;\nfor(int p=2;p<=n;p++) if(isP[p]) for(int s=p;s<=n;s++) dp[s]+=dp[s-p];\ncout<<dp[n]<<endl; return 0;}"
  },
  {
    "id": "2021-5",
    "why": "按递推式生成后用前缀和 O(n²) 找最短子段（参考可能二分/双指针）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long n,S; if(!(cin>>n>>S)) return 0;\nlong long a1,b; cin>>a1>>b;\nconst long long MOD=1000000007LL;\nvector<long long> a(n); a[0]=a1%MOD; for(long long i=1;i<n;i++) a[i]=a[i-1]*b%MOD;\nvector<long long> pre(n+1,0); for(long long i=0;i<n;i++) pre[i+1]=pre[i]+a[i];\nlong long best=-1;\nfor(long long i=0;i<n;i++){ for(long long j=i;j<n;j++){\n  long long s=pre[j+1]-pre[i];\n  if(s>=S){ long long len=j-i+1; if(best<0||len<best) best=len; break; } } }\ncout<<best<<endl; return 0;}"
  },
  {
    "id": "2025-2",
    "why": "按题面的四级优先级逐条实现排序（对子/最大牌/剩余牌/名字）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint cardVal(const string& c){ if(c==\"J\")return 11; if(c==\"Q\")return 12; if(c==\"K\")return 13; if(c==\"A\")return 14; if(c==\"2\")return 15; return atoi(c.c_str()); }\nstruct P{ string name; vector<int> v; };\nbool isPair(const vector<int>& v){ return v[0]==v[1] || v[1]==v[2] || v[0]==v[2]; }\nvector<int> order3(const vector<int>& v){\n  int a=v[0],b=v[1],c=v[2];\n  if(a==b||a==c||b==c){ int pairV = (a==b||a==c)?a:b; int rest = (pairV==a)?((b==c)?b:b):c;\n    int other = -1; vector<int> t=v; sort(t.begin(), t.end());\n    // rest = 那个不等于 pairV 的；若三张全等则 rest = pairV\n    other = pairV; for(int x : v) if(x!=pairV){ other=x; break; }\n    vector<int> r = {pairV, pairV, other};\n    // 三张全等时 other 仍是 pairV，上面循环找不到，保持 pairV\n    return r; }\n  vector<int> r=v; sort(r.begin(), r.end(), greater<int>()); return r; }\nint main(){ int n; if(!(cin>>n)) return 0; vector<P> ps(n);\nfor(int i=0;i<n;i++){ string nm,c1,c2,c3; cin>>nm>>c1>>c2>>c3;\n ps[i].name=nm; ps[i].v={cardVal(c1),cardVal(c2),cardVal(c3)}; }\nstable_sort(ps.begin(), ps.end(), [](const P&x, const P&y){\n bool px=isPair(x.v), py=isPair(y.v); if(px!=py) return px;\n vector<int> ox=order3(x.v), oy=order3(y.v);\n if(ox[0]!=oy[0]) return ox[0]>oy[0];\n if(ox[1]!=oy[1]) return ox[1]>oy[1];\n if(ox[2]!=oy[2]) return ox[2]>oy[2];\n return x.name < y.name; });\nfor(auto&p:ps) cout<<p.name<<endl; return 0;}"
  },
  {
    "id": "2021-2",
    "why": "二维前缀和 + 枚举所有子矩形（rows,cols≤20）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long rows,cols,nones,k; if(!(cin>>rows>>cols>>nones>>k)) return 0;\nvector<vector<long long>> g(rows+1, vector<long long>(cols+1,0));\nfor(long long i=0;i<nones;i++){ long long x,y; cin>>x>>y; g[x][y]=1; }\nvector<vector<long long>> ps(rows+1, vector<long long>(cols+1,0));\nfor(long long i=1;i<=rows;i++) for(long long j=1;j<=cols;j++)\n ps[i][j] = g[i][j] + ps[i-1][j] + ps[i][j-1] - ps[i-1][j-1];\nlong long cnt=0;\nfor(long long x1=1;x1<=rows;x1++) for(long long x2=x1;x2<=rows;x2++)\n for(long long y1=1;y1<=cols;y1++) for(long long y2=y1;y2<=cols;y2++){\n  long long s = ps[x2][y2] - ps[x1-1][y2] - ps[x2][y1-1] + ps[x1-1][y1-1];\n  if(s>=k) cnt++; }\ncout<<cnt<<endl; return 0;}"
  },
  {
    "id": "2021-3",
    "why": "从每个起点往右扩，遇到重复就停（字母只有 26 个，窗口不会超过 26）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ string s; if(!(cin>>s)) return 0;\nint best=0, n=s.size();\nfor(int i=0;i<n;i++){ int seen=0, len=0;\n for(int j=i;j<n;j++){ int b=1<<(s[j]-97); if(seen & b) break; seen|=b; len++; if(len>26) break; }\n if(len>best) best=len; }\ncout<<best<<endl; return 0;}"
  },
  {
    "id": "2024-2",
    "why": "容斥 + LCM 剪枝（LCM>r 就剪掉，n≤50 也跑得动）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nlong long L_, R_; vector<long long> A; long long total=0;\nlong long gcdll(long long a,long long b){ while(b){ long long t=a%b; a=b; b=t; } return a; }\nvoid dfs(int idx, long long lcm, int sign){\n if(lcm>0){ total += sign * (R_/lcm - (L_-1)/lcm); }\n for(int i=idx;i<(int)A.size();i++){\n  long long g = gcdll(lcm, A[i]);\n  long long nl = lcm / g;\n  if(nl > R_/A[i]) continue;\n  nl *= A[i];\n  dfs(i+1, nl, -sign); } }\nint main(){ int T; if(!(cin>>T)) return 0; while(T--){\n long long n,l,r; cin>>n>>l>>r;\n vector<long long> tmp(n); for(auto&v:tmp) cin>>v;\n sort(tmp.begin(), tmp.end()); tmp.erase(unique(tmp.begin(), tmp.end()), tmp.end());\n A.clear(); for(long long v:tmp){ bool redundant=false;\n  for(long long u:A) if(v % u == 0){ redundant=true; break; }\n  if(!redundant) A.push_back(v); }\n L_=l; R_=r; total=0;\n // 把正号那层也算进去：dfs 里每个节点都累加自己的贡献\n for(int i=0;i<(int)A.size();i++){\n  long long g=gcdll(1,A[i]); long long nl=A[i];\n  if(nl>R_) continue;\n  dfs(i+1, nl, 1); }\n cout<<total<<endl; } return 0;}"
  },
  {
    "id": "2024-3",
    "why": "二分最少分钟数（判据 Σ floor(T/a_i) ≥ k）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main(){ long long n,k; if(!(cin>>n>>k)) return 0;\nvector<long long> a(n); long long mn=LLONG_MAX; for(auto&v:a){ cin>>v; if(v<mn) mn=v; }\nauto ok=[&](long long T){ unsigned long long s=0; for(long long v:a){ s += (unsigned long long)(T/v); if(s>=(unsigned long long)k) return true; } return s>=(unsigned long long)k; };\nlong long lo=0, hi=mn*k;   // 最快那台单独干也够了\nwhile(lo<hi){ long long mid = lo + (hi-lo)/2; if(ok(mid)) hi=mid; else lo=mid+1; }\ncout<<lo<<endl; return 0;}"
  },
  {
    "id": "2025-7",
    "why": "按题面公式：min(cost) + Kruskal 生成树成本（len×c）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nstruct DSU{ vector<int> p; DSU(int n){ p.resize(n+1); for(int i=0;i<=n;i++) p[i]=i; }\n int find(int x){ while(p[x]!=x){ p[x]=p[p[x]]; x=p[x]; } return x; }\n bool uni(int a,int b){ a=find(a); b=find(b); if(a==b) return false; p[a]=b; return true; } };\nint main(){ long long n,m,c; if(!(cin>>n>>m>>c)) return 0;\nvector<long long> cost(n); long long mn=LLONG_MAX; for(auto&v:cost){ cin>>v; if(v<mn) mn=v; }\nvector<array<long long,3>> es(m);\nfor(auto&e:es){ cin>>e[0]>>e[1]>>e[2]; e[2]*=c; }\nsort(es.begin(), es.end(), [](const array<long long,3>&a, const array<long long,3>&b){ return a[2]<b[2]; });\nDSU d(n); long long tot=0;\nfor(auto&e:es) if(d.uni((int)e[0],(int)e[1])) tot+=e[2];\ncout<<(mn+tot)<<endl; return 0;}"
  },
  {
    "id": "2025-3",
    "why": "Kruskal 建树后，用朴素 DFS 求树上路径最大边（参考另有倍增 LCA）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nstruct DSU{ vector<int> p; DSU(int n){ p.resize(n+1); for(int i=0;i<=n;i++) p[i]=i; }\n int find(int x){ while(p[x]!=x){ p[x]=p[p[x]]; x=p[x]; } return x; }\n bool uni(int a,int b){ a=find(a); b=find(b); if(a==b) return false; p[a]=b; return true; } };\nint n,m;\nvector<vector<pair<int,long long>>> adj;\nbool dfsMax(int cur,int pre,int target,long long curMax,long long& out){\n if(cur==target){ out=curMax; return true; }\n for(auto&pr:adj[cur]){ int nx=pr.first; long long w=pr.second;\n  if(nx==pre) continue;\n  long long nm=max(curMax,w);\n  if(dfsMax(nx,cur,target,nm,out)) return true; }\n return false; }\nint main(){ if(!(cin>>n>>m)) return 0;\nvector<array<long long,3>> es(m);\nfor(long long i=0;i<m;i++){ long long u,v,w; cin>>u>>v>>w; es[i]={u,v,w}; }\nif(n==1){ cout<<0<<endl; return 0; }\nvector<int> idx(m); iota(idx.begin(), idx.end(), 0);\nstable_sort(idx.begin(), idx.end(), [&](int a,int b){ return es[a][2]<es[b][2]; });\nDSU d(n); vector<char> inMst(m,0); long long sum=0;\nadj.assign(n+1, {});\nfor(int k=0;k<m;k++){ int i=idx[k]; long long u=es[i][0],v=es[i][1],w=es[i][2];\n if(d.uni((int)u,(int)v)){ inMst[i]=1; sum+=w; adj[u].push_back({(int)v,w}); adj[v].push_back({(int)u,w}); } }\nlong long best = sum;\nfor(int i=0;i<m;i++){ long long u=es[i][0], v=es[i][1], w=es[i][2];\n long long np = (u & v);\n long long removed;\n if(inMst[i]) removed = w;\n else { long long mx=0; dfsMax((int)u, -1, (int)v, 0, mx); removed = mx; }\n long long cand = sum - removed + np;\n if(cand < best) best = cand; }\ncout<<best<<endl; return 0;}"
  },
  {
    "id": "2025-8",
    "why": "按题面语义重写：全局「停过」标记 + bitset 存塌陷格（参考是整份拷贝网格）",
    "cpp": "#include <bits/stdc++.h>\nusing namespace std;\n// 独立实现：同样按题面语义（全局「停过」标记 + 每状态各自的塌陷格），\n// 但塌陷用 bitset 存，不整份拷贝网格；用 deque 手写队列。\nstruct St { int x, y; vector<unsigned long long> blocked; int steps; };\nint main(){\n  int n, m; if(!(cin>>n>>m)) return 0;\n  vector<string> g(n); for(auto&s:g) cin>>s;\n  int sx,sy,ex,ey; cin>>sx>>sy>>ex>>ey; sx--;sy--;ex--;ey--;\n  int cells = n*m, words = (cells+63)/64;\n  auto id = [&](int x,int y){ return x*m+y; };\n  auto isBlocked = [&](const vector<unsigned long long>& b, int x,int y){ int k=id(x,y); return (b[k/64]>>(k%64))&1ULL; };\n  vector<char> visited(cells, 0);\n  deque<St> q;\n  vector<unsigned long long> empty(words, 0);\n  q.push_back({sx, sy, empty, 0});\n  visited[id(sx,sy)] = 1;\n  const int dx[4] = {-1,1,0,0}, dy[4] = {0,0,-1,1};\n  while(!q.empty()){\n    St cur = q.front(); q.pop_front();\n    for(int d=0; d<4; d++){\n      int x = cur.x, y = cur.y;\n      while(true){\n        int nx = x+dx[d], ny = y+dy[d];\n        if(nx<0||nx>=n||ny<0||ny>=m) break;\n        if(g[nx][ny] == '#') break;\n        if(isBlocked(cur.blocked, nx, ny)) break;\n        x = nx; y = ny;\n      }\n      if(x==ex && y==ey){ cout << cur.steps+1 << endl; return 0; }\n      if(!visited[id(x,y)] && !isBlocked(cur.blocked, x, y)){\n        vector<unsigned long long> nb = cur.blocked;\n        int k = id(cur.x, cur.y);\n        nb[k/64] |= (1ULL << (k%64));\n        visited[id(x,y)] = 1;\n        q.push_back({x, y, nb, cur.steps+1});\n      }\n    }\n  }\n  cout << -1 << endl;\n  return 0;\n}"
  }
];

const CPP_FLAGS = ["-O2", "-std=c++17"];
const RUN_TIMEOUT_MS = 30000;
const HEADER_INCLUDE = "#include <bits/stdc++.h>";
const header = path.join(TMP, "stdlib.hpp");
const testInput = path.join(TMP, "case.in");

function compile(args) {
  return spawnSync("g++", [...CPP_FLAGS, ...args], {
    encoding: "utf8", timeout: 60000, windowsHide: true,
  });
}

function runCase(executable) {
  // 用文件供给 stdin，避免 Windows 在同步管道传输时卡住进程。
  const fd = fs.openSync(testInput, "r");
  try {
    return spawnSync(executable, [], {
      stdio: [fd, "pipe", "pipe"], encoding: "utf8",
      timeout: RUN_TIMEOUT_MS, windowsHide: true,
    });
  } finally {
    fs.closeSync(fd);
  }
}

fs.writeFileSync(header, HEADER_INCLUDE + "\n");
const pch = compile(["-x", "c++-header", header, "-o", header + ".gch"]);
const usePch = pch.status === 0 && fs.existsSync(header + ".gch");
if (!usePch) console.log("  · 标准库预编译头未生成，本次逐题编译。");

let total = 0, bad = 0, incomplete = 0, compileFailures = 0;
const allIds = fs.readdirSync(path.join(ROOT, "problems")).filter(f => f.endsWith(".json")).map(f => f.replace(/\.json$/, ""));
for (const { id, why, cpp } of IMPLS) {
  const cppPath = path.join(TMP, id + ".cpp");
  const exePath = path.join(TMP, id + (process.platform === "win32" ? ".exe" : ""));
  // 只替换文件开头的原有标准库包含行，保留后续预处理顺序和行号。
  const source = usePch && cpp.startsWith(HEADER_INCLUDE + "\n")
    ? cpp.replace(HEADER_INCLUDE, '#include "stdlib.hpp"')
    : cpp;
  fs.writeFileSync(cppPath, source);
  const c = compile(["-o", exePath, cppPath]);
  if (c.status !== 0) {
    const detail = c.error?.message || c.stderr?.trim().split("\n")[0] || "退出码 " + c.status;
    console.log("  x " + id + " 独立实现编译失败：" + detail);
    compileFailures++;
    continue;
  }

  const prob = JSON.parse(fs.readFileSync(path.join(ROOT, "problems", id + ".json"), "utf8"));
  const tests = prob.tests || [];
  let mismatches = 0, timedOut = 0, firstFailure = "";
  for (const [index, test] of tests.entries()) {
    const name = test.name || "test-" + (index + 1);
    fs.writeFileSync(testInput, test.input);
    let run = runCase(exePath);
    total++;
    if (run.error?.code === "ETIMEDOUT") {
      console.log("  · " + id + " " + name + " 首次超时，按原时限重跑一次");
      run = runCase(exePath);
    }
    if (run.error?.code === "ETIMEDOUT") {
      timedOut++;
      console.log("  ! " + id + " " + name + " 重跑仍超时");
      continue;
    }
    const got = run.stdout || "", expected = String(test.output || "");
    const runError = run.error?.message || run.signal || (run.status !== 0 ? "退出码 " + run.status : "");
    if (runError || !sameOutput(got, expected)) {
      mismatches++;
      firstFailure ||= name + " " + (runError || "独立=" + got.slice(0, 30) + " 期望=" + expected.slice(0, 30));
    }
  }

  bad += mismatches;
  incomplete += timedOut;
  if (mismatches) console.log("  x " + id.padEnd(9) + mismatches + "/" + tests.length + " 个测试失败 —— " + firstFailure);
  if (!mismatches && !timedOut) console.log("  v " + id.padEnd(9) + tests.length + " 个测试全部一致   （" + why + "）");
}

console.log("");
console.log("独立实现验证：" + (total - bad - incomplete) + " / " + total + " 个测试与 expected 一致" +
  (incomplete ? "（" + incomplete + " 个测试重跑仍超时）" : "") +
  (compileFailures ? "（" + compileFailures + " 道题编译失败）" : ""));
console.log("覆盖 " + IMPLS.length + " / " + allIds.length + " 题（其余 " + allIds.filter(id => !IMPLS.some(impl => impl.id === id)).length + " 题尚未另写独立实现）");
if (bad || compileFailures) process.exit(1);
if (incomplete) {
  console.log("独立实现验证状态：incomplete（有用例未能在本次运行完成，需重跑确认）");
  process.exit(2);
}
process.exit(0);
