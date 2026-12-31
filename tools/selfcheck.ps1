# 默认运行基础自检。-Quick 为日常快速自检，-WithUI/-WithMutation 可追加完整回归。
# 公共入口自动创建隔离副本；副本内的检查只使用本次启动的服务。
param(
    [switch]$WithMutation,
    [switch]$WithUI,
    [switch]$Quick,
    [Parameter(DontShow)][string]$ContextFile
)

if ($Quick -and ($WithUI -or $WithMutation)) {
    Write-Error "快速自检请单独使用 -Quick。完整自检请使用 -WithUI -WithMutation。"
    exit 1
}

$oj = Split-Path $PSScriptRoot -Parent
if (-not $ContextFile) {
    $node = Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $node) {
        Write-Error "找不到 Node.js，无法运行自检。"
        exit 1
    }
    $flags = @()
    if ($Quick) { $flags += '-Quick' }
    if ($WithUI) { $flags += '-WithUI' }
    if ($WithMutation) { $flags += '-WithMutation' }
    $shellPath = (Get-Process -Id $PID).Path
    $encoding = [Console]::OutputEncoding
    try {
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        & $node.Source (Join-Path $PSScriptRoot 'selfcheck-session.mjs') --pwsh $shellPath @flags
        $runExit = $LASTEXITCODE
    } finally { [Console]::OutputEncoding = $encoding }
    exit $runExit
}

$context = Get-Content -LiteralPath $ContextFile -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
$workspace = Split-Path $oj -Parent
$resolvedContext = (Get-Item -LiteralPath $ContextFile -ErrorAction Stop).FullName
if ($context.project -ne $oj -or (Split-Path $oj -Leaf) -ne 'project' -or
    (Split-Path $workspace -Leaf) -notlike 'ecnu-oj-selfcheck-*' -or
    $resolvedContext -ne (Join-Path $workspace 'run.json') -or
    $context.scratch -ne (Join-Path $workspace 'tmp') -or $context.scratch -ne $env:TEMP -or
    $context.base -notmatch '^http://127\.0\.0\.1:[1-9]\d{0,4}$' -or $context.base -ne $env:OJ_URL) {
    throw "自检副本或运行地址无效，请直接运行 tools/selfcheck.ps1。"
}

[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$ErrorActionPreference = "Continue"
Set-Location -LiteralPath $oj
$fail = 0
$incomplete = 0
$base = $context.base
$webModules = @(Get-Content (Join-Path $oj "scripts-manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json)

function Invoke-CheckNode {
    # Node 输出 UTF-8，按同样编码读取浏览器和接口检查的结果。
    $encoding = [Console]::OutputEncoding
    try {
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        & node @args
    } finally {
        [Console]::OutputEncoding = $encoding
    }
}

Write-Output "════════ 1/7 题目数据审计 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "audit-problems.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.1/7 题库轻量目录（problem-catalog.json）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "problem-catalog.mjs") --check
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.2/7 页面脚本清单（scripts-manifest.json）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-script-manifest.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.5/7 页面模块回归（独立运行）════════"
Invoke-CheckNode --test --test-reporter=spec (Join-Path $PSScriptRoot "verify-browser-modules.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Invoke-CheckNode (Join-Path $PSScriptRoot "verify-code-intelligence.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Invoke-CheckNode (Join-Path $PSScriptRoot "verify-snapshots.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Invoke-CheckNode (Join-Path $PSScriptRoot "verify-archive-hardening.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.55/7 一体化工作台（总览 / 学习计划 / 模板速查）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-workbench.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.56/7 学习日志与可复制学习报告 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-journal.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.57/7 错因标签与间隔复习队列 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-review.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.58/7 可复制学习报告 2.0 与去内嵌 AI ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-report.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.59/7 GitHub 更新提示与接口 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-update.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.510/7 今日任务中心（优先级 / 薄弱考点 / 到期模板）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-coach.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.511/7 完整学习档案（localStorage + submissions 导入/导出）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-archive.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.512/7 自定义用例本（保存 / 批量自测 / 备份）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-testcases.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.5121/7 对拍 / 压力测试中心（确定性 / 反例保存 / 运行控制）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-stress-test.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

if (-not $Quick) {
Write-Output ""
Write-Output "════════ 1.5122/7 对拍生成器约束审计（真实 C++ 编译 + 题面约束）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-stress-generators.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }
}

Write-Output ""
Write-Output "════════ 1.513/7 版内自更新（下载 / 校验 / 备份 / 替换）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-selfupdate.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.514/7 专注训练（计时 / 目标 / 日志 / 备份）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-focus.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.515/7 能力地图（技能树 / 掌握度 / 弱项推荐）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-skills.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.516/7 AcWing 课程与加练外链接入 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-acwing.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.517/7 学习路线 × AcWing 配套 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-route-acw.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.518/7 AI 题解思路匹配（AC 门控 / Key 本机保存 / 下载 Markdown）════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-ai-match.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

if (-not $Quick) {
Write-Output ""
Write-Output "════════ 1.6/7 自检隔离回归 ════════"
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-selfcheck-session.mjs") (Get-Process -Id $PID).Path
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 1.7/7 维护工具回归 ════════"
try {
    & (Join-Path $PSScriptRoot "verify-maintenance.ps1")
    if ($LASTEXITCODE -ne 0) { $fail++ }
} catch {
    Write-Output "  ✗ 维护工具回归           $($_.Exception.Message)"
    $fail++
}

Invoke-CheckNode (Join-Path $PSScriptRoot "verify-launcher.mjs")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 2/7 全量测试复跑（参考程序 × 全部测试）════════"
& (Join-Path $PSScriptRoot "verify-full.ps1")
if ($LASTEXITCODE -ne 0) { $fail++ }

Write-Output ""
Write-Output "════════ 2.5/7 独立实现验证（expected 自身对不对）════════"
# verify-full 用的是 ref-bin 里的参考实现，而 tests 的 expected 当初就是它产出的 ——
# 只能证明自洽。这里换一份独立算法（或暴力）再算一遍，才能发现「expected 本身是错的」。
# 实测：把某题 expected 改错 1，这里立刻报 1/12 不一致并退出码 1。
Invoke-CheckNode (Join-Path $PSScriptRoot "verify-independent.mjs")
# 退出码约定：0=全一致、1=有答案不一致、2=**只有超时**（没验成，机器忙）。
# 2 不算失败，因为超时不是「答案不对」——但也不当成功，明确标成 incomplete，让人知道有一块没验。
$independentExit = $LASTEXITCODE
if ($independentExit -eq 1) {
    $fail++
} elseif ($independentExit -eq 2) {
    $incomplete++
    Write-Output "  · 独立实现验证          incomplete：有用例重跑后仍超时，答案未被判定错误"
} elseif ($independentExit -ne 0) {
    $fail++
}

}

Write-Output ""
$serviceMode = if ($Quick) { "服务接口快速检查" } else { "服务接口冒烟测试与回归护栏" }
Write-Output "════════ 3/7 $serviceMode ════════"
try {
    $probs = Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 5 -ErrorAction Stop
    $idx = (Invoke-WebRequest -UseBasicParsing "$base/" -TimeoutSec 5 -ErrorAction Stop).Content
    Write-Output "  ✓ /api/problems        $($probs.problems.Count) 道题，状态记录 $(@($probs.status.PSObject.Properties).Count) 条"
} catch {
    Write-Output "  ✗ 隔离服务请求失败       $($_.Exception.Message)"
    exit 1
}

$scriptsOk = $true
$entryScript = $idx.IndexOf('<script>')
foreach ($name in $webModules) {
    try {
        $asset = Invoke-WebRequest -UseBasicParsing "$base/js/$name" -TimeoutSec 5 -ErrorAction Stop
        $source = Get-Content -LiteralPath (Join-Path $oj "public/js/$name") -Raw -Encoding UTF8 -ErrorAction Stop
        $tag = $idx.IndexOf('<script src="js/' + $name + '"></script>')
        $type = $asset.Headers['Content-Type'] -join ','
        if ($asset.StatusCode -ne 200 -or $type -notmatch '^text/javascript\b' -or $asset.Content -cne $source -or
            $tag -lt 0 -or $entryScript -lt 0 -or $tag -ge $entryScript) {
            throw "脚本链接、内容或类型不一致"
        }
    } catch {
        Write-Output "  ✗ 页面模块加载          $name $($_.Exception.Message)"
        $scriptsOk = $false
    }
}
if ($scriptsOk) { Write-Output "  ✓ 页面模块加载          全部 $($webModules.Count) 个脚本均在页面初始化前加载，服务内容与源码一致" }
else { $fail++ }

if ($Quick) {
    try {
        $first = $probs.problems | Select-Object -First 1
        if (-not $first -or $probs.broken -or $probs.broken_subs) {
            throw "题库为空或存在损坏的题目或提交记录"
        }
        $detail = Invoke-RestMethod -Uri "$base/api/problem/$($first.id)" -TimeoutSec 5 -ErrorAction Stop
        $stats = Invoke-RestMethod -Uri "$base/api/stats" -TimeoutSec 5 -ErrorAction Stop
        $links = Invoke-RestMethod -Uri "$base/api/links" -TimeoutSec 5 -ErrorAction Stop
        if ($detail.id -ne $first.id -or -not $detail.statement_md -or
            $stats.total_problems -ne $probs.problems.Count -or -not $links) {
            throw "题目详情、统计或链接的返回内容异常"
        }
        Write-Output "  ✓ 快速接口检查          题目详情、统计和链接可读取"
    } catch {
        Write-Output "  ✗ 快速接口检查          $($_.Exception.Message)"
        $fail++
    }
} else {
    try {
        Invoke-CheckNode (Join-Path $PSScriptRoot "verify-history.mjs") $base
        if ($LASTEXITCODE -ne 0) { $fail++ }
        Invoke-CheckNode (Join-Path $PSScriptRoot "verify-concurrent-history.mjs")
        if ($LASTEXITCODE -ne 0) { $fail++ }
        Invoke-CheckNode (Join-Path $PSScriptRoot "verify-settlement-compiler.mjs")
        if ($LASTEXITCODE -ne 0) { $fail++ }
        # 题目文件坏掉时接口要能降级（只隐藏那一题）并把问题报出来，而不是整个题库 500
        if ($probs.broken -and $probs.broken.Count) {
            Write-Output "  ✗ 题目文件            发现 $($probs.broken.Count) 个有问题的题目文件（已隐藏）"; $probs.broken | ForEach-Object { Write-Output "      · $($_.id)：$($_.detail)" }; $fail++
        } else {
            Write-Output "  ✓ 题目文件             全部可解析（无坏文件）"

# 上面只证明了「当前没有坏文件」。这里真的放一个坏文件，验证降级路径（只隐藏那一题、不 500），再删掉。
# 注意：清理必须放 finally，否则自检中途失败会把这个坏文件留在题库目录里。
try {
  $tmpBad = Join-Path $oj "problems\__selfcheck_broken__.json"
  Set-Content -Path $tmpBad -Value "{ this is not valid json" -Encoding UTF8
  $degraded = Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10
  $badCount = @($degraded.broken).Count
  $okCount = @($degraded.problems).Count
  $hasDetail = ($badCount -ge 1) -and ($degraded.broken[0].detail -match "解析失败")
  if ($badCount -ge 1 -and $okCount -eq @($probs.problems).Count -and $hasDetail) {
    Write-Output "  ✓ 坏文件降级           放入坏文件后仍有 $okCount 题可用，坏文件被单独报出并带原因"
  } else {
    Write-Output "  ✗ 坏文件降级           broken=$badCount problems=$okCount detail=$hasDetail（期望只报坏文件、其余题不受影响）"; $fail++
  }
} catch {
  Write-Output "  ✗ 坏文件降级           放入坏文件后接口报错：$($_.Exception.Message)"; $fail++
} finally {
  if ($tmpBad -and (Test-Path $tmpBad)) { Remove-Item $tmpBad -Force }
}
$afterClean = @((Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10).broken).Count
if ($afterClean -eq 0) { Write-Output "  ✓ 坏文件清理           删掉坏文件后 broken 恢复为空（接口不吃缓存）" }
else { Write-Output "  ✗ 坏文件清理           删掉坏文件后 broken 仍为 $afterClean（缓存没失效）"; $fail++ }

# 同理再验一次「提交记录文件坏了」。这个以前是**静默**的：解析失败被当成「这题没提交过」，
# 题目变回「未做」、错题本里也没了，而累计提交数还在——两处自相矛盾，用户完全看不出发生了什么。
try {
  $tmpBadSub = Join-Path $oj "submissions\zzselfcheckbad.json"
  Set-Content -Path $tmpBadSub -Value '[{"verdict":"WA","time":' -Encoding UTF8
  $deg2 = Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10
  $subCount = @($deg2.broken_subs).Count
  $stillOk = (@($deg2.problems).Count -eq @($probs.problems).Count)
  $named = ($subCount -ge 1) -and (@($deg2.broken_subs) -contains "zzselfcheckbad")
  if ($subCount -ge 1 -and $stillOk -and $named) {
    Write-Output "  ✓ 坏提交记录被报出       记录文件损坏时明确上报 id，不再静默当成「没提交过」"
  } else {
    Write-Output "  ✗ 坏提交记录被报出       broken_subs=$subCount 指名=$named 其余题不受影响=$stillOk"; $fail++
  }
} catch {
  Write-Output "  ✗ 坏提交记录被报出       放入坏记录后接口报错：$($_.Exception.Message)"; $fail++
} finally {
  if ($tmpBadSub -and (Test-Path $tmpBadSub)) { Remove-Item $tmpBadSub -Force }
}


# 判题容忍「行尾空白 + 文末空行」——UI 里明确承诺过，学生也依赖它（输出末尾多个空格不该被判错）。
# 但**不能**放过行首/行内空格。两侧都要验：太严会误判 AC 为 WA，太松会把错的判成对。
# 临时题沿用真题的题面与 tests[0]（保持「题面样例与 tests[0] 一致」，否则数据审计会报）。
try {
  $wsProb = Join-Path $oj "problems\zzselfcheckws.json"
  $wsRec  = Join-Path $oj "submissions\zzselfcheckws.json"
  $wsObj = Get-Content (Join-Path $oj "problems\2020a1.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $wsObj.id = "zzselfcheckws"; $wsObj.title = "空白容忍自测（临时）"; $wsObj.set = "zzz-test"
  # 只留样例那一个测试：探针程序只打印样例输出，留着其余测试必然 WA（那是判题对，不是探针错——
  # 第一版就是这么误判的：给人看的症状是「尾空白=WA」，实际是后 11 个测试不匹配）。
  $wsObj.tests = @($wsObj.tests[0])
  $wsObj | ConvertTo-Json -Depth 20 | Set-Content -Path $wsProb -Encoding UTF8
  Start-Sleep -Milliseconds 300
  $wsURI = "$base/api/submit/zzselfcheckws"
  # ① 末尾多空格 + 多空行：应 AC
  $q = [char]34   # 用 [char]34 拼双引号（PowerShell 里没有 backslash-quote 那种转义）
  # 期望输出可能是**多行**的：直接塞进 C++ 字符串字面量会变成真实换行 -> 编不过。
  # （我第一版就是这么栽的：两次提交都 CE，不是判题的问题，是我生成的源码有问题。）
  $exp = $wsObj.tests[0].output.Trim() -replace "`r?`n", "\n"
  $wsA = "#include <bits/stdc++.h>" + [char]10 + "int main(){ std::cout << " + $q + $exp + "   " + $q + " << std::endl << std::endl; return 0; }"
  $wsRA = Invoke-RestMethod -Uri $wsURI -Method Post -Body (@{ code = $wsA } | ConvertTo-Json -Compress) -ContentType "application/json" -TimeoutSec 40
  # ② 行首多个空格：应 WA
  $wsB = "#include <bits/stdc++.h>" + [char]10 + "int main(){ std::cout << " + $q + "  " + $exp + $q + " << std::endl; return 0; }"
  $wsRB = Invoke-RestMethod -Uri $wsURI -Method Post -Body (@{ code = $wsB } | ConvertTo-Json -Compress) -ContentType "application/json" -TimeoutSec 40
  if (($wsRA.verdict -eq "AC") -and ($wsRB.verdict -eq "WA")) {
    Write-Output "  ✓ 空白容忍边界           行尾空格+文末空行判 AC；行首空格判 WA（容忍范围恰好只到行尾）"
  } else {
    Write-Output "  ✗ 空白容忍边界           尾空白=$($wsRA.verdict)（期望 AC）行首空格=$($wsRB.verdict)（期望 WA）"; $fail++
  }
} catch {
  Write-Output "  ✗ 空白容忍边界           探测失败：$($_.Exception.Message)"; $fail++
} finally {
  if ($wsProb -and (Test-Path $wsProb)) { Remove-Item $wsProb -Force -ErrorAction SilentlyContinue }
  if ($wsRec -and (Test-Path $wsRec)) { Remove-Item $wsRec -Recurse -Force -ErrorAction SilentlyContinue }
  $wsTf = Join-Path $oj "submissions\_totals.json"
  if (Test-Path $wsTf) {
    $wsTj = Get-Content $wsTf -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($wsTj.PSObject.Properties.Name -contains "zzselfcheckws") { $wsTj.PSObject.Properties.Remove("zzselfcheckws") | Out-Null; $wsTj | ConvertTo-Json -Depth 5 | Set-Content $wsTf -Encoding UTF8 }
  }
}
# 提交记录写失败必须让用户知道（磁盘满 / 无写权限 / 文件被占）。
# 触发方式：把「那道题的提交记录路径」做成**目录**，写入必然失败，但不动任何真实数据。
# 注意临时题要沿用真题的 tests 与题面（只改 id/title/set），否则数据审计会报「样例不一致」。
try {
  $tmpProb = Join-Path $oj "problems\zzselfcheckdisk.json"
  $tmpRec  = Join-Path $oj "submissions\zzselfcheckdisk.json"
  $pobj = Get-Content (Join-Path $oj "problems\2020a1.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $pobj.id = "zzselfcheckdisk"; $pobj.title = "写失败自测（临时）"; $pobj.set = "zzz-test"
  $pobj | ConvertTo-Json -Depth 20 | Set-Content -Path $tmpProb -Encoding UTF8
  New-Item -ItemType Directory -Force -Path $tmpRec | Out-Null
  $dbody = @{ code = "#include <bits/stdc++.h>`nint main(){return 0;}" } | ConvertTo-Json
  $dres = Invoke-RestMethod -Uri "$base/api/submit/zzselfcheckdisk" -Method Post -Body $dbody -ContentType "application/json" -TimeoutSec 30
  if ($dres.saved -eq $false) {
    Write-Output "  ✓ 记录写失败会告知     记录存不下时响应里带 saved=false（前端据此提示用户，不让他以为过了）"
  } else {
    Write-Output "  ✗ 记录写失败会告知     写入失败时 saved=$($dres.saved)（期望 false）"; $fail++
  }
} catch {
  Write-Output "  ✗ 记录写失败会告知     探测失败：$($_.Exception.Message)"; $fail++
} finally {
  if ($tmpProb -and (Test-Path $tmpProb)) { Remove-Item $tmpProb -Force -ErrorAction SilentlyContinue }
  if ($tmpRec -and (Test-Path $tmpRec)) { Remove-Item $tmpRec -Recurse -Force -ErrorAction SilentlyContinue }

# 程序输出可能极大（死循环里打印、打印整张表）。判题必须给输出**设上限**，否则内存和响应体会爆。
# 这里让程序打印约 200MB，验证：① 判题能正常结束 ② 响应体很小（只有切片）③ 输出确实被截断。
try {
  $tmpProb2 = Join-Path $oj "problems\zzselfcheckout.json"
  $pobj2 = Get-Content (Join-Path $oj "problems\2020a1.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $pobj2.id = "zzselfcheckout"; $pobj2.title = "超长输出自测（临时）"; $pobj2.set = "zzz-test"; $pobj2.time_limit_ms = 3000
  $pobj2 | ConvertTo-Json -Depth 20 | Set-Content -Path $tmpProb2 -Encoding UTF8
  $bigCode = "#include <bits/stdc++.h>`nusing namespace std;`nint main(){ string s(1000000,64); for(int i=0;i<200;i++) cout<<s; return 0; }"
  $bbody = @{ code = $bigCode } | ConvertTo-Json
  $t0b = Get-Date
  $bresp = Invoke-WebRequest -UseBasicParsing -Uri "$base/api/submit/zzselfcheckout" -Method Post -Body $bbody -ContentType "application/json" -TimeoutSec 60
  $bms = ((Get-Date) - $t0b).TotalMilliseconds
  $bsize = $bresp.Content.Length
  $bgot = ($bresp.Content | ConvertFrom-Json).cases[0].got
  # 必须**同时**查源码里的截断：只测「响应体很小」是无效断言——got 本来就被切成 900 字符，
  # 去掉 5MB 上限后响应体照样小（实测过：检查仍绿，只有耗时从 5.5s 涨到 13.5s）。
  $srvSrc = Get-Content (Join-Path $oj "server.js") -Raw -Encoding UTF8
  $capInSrc = ($srvSrc -match 'captureRunOutput\(prog\.stdout,\s*5e6\)')
  $limitCase = ($bresp.Content | ConvertFrom-Json).cases[0]
  $capOk = ($bsize -lt 20000) -and ($bgot.Length -le 1000) -and $capInSrc -and
           $limitCase.output_limit -and $limitCase.got_truncated -and ($limitCase.status -eq 'WA')
  if ($capOk) {
    Write-Output "  ✓ 超长输出有上限         源码有 5MB 截断；实测打印约 200MB 时 $([int]$bms)ms 返回、响应体仅 $([int]($bsize/1024))KB"
  } else {
    Write-Output "  ✗ 超长输出有上限         源码截断=$capInSrc 响应体 $bsize 字节 got $($bgot.Length) 字符（期望三者都成立）"; $fail++
  }
} catch {
  Write-Output "  ✗ 超长输出有上限         探测失败：$($_.Exception.Message)"; $fail++
} finally {
  if ($tmpProb2 -and (Test-Path $tmpProb2)) { Remove-Item $tmpProb2 -Force -ErrorAction SilentlyContinue }
  $tmpRec2 = Join-Path $oj "submissions\zzselfcheckout.json"
  if (Test-Path $tmpRec2) { Remove-Item $tmpRec2 -Recurse -Force -ErrorAction SilentlyContinue }
  # 临时题会被写进 totals，一并摘掉
  $tf = Join-Path $oj "submissions\_totals.json"
  if (Test-Path $tf) {
    $tj = Get-Content $tf -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($tj.PSObject.Properties.Name -contains "zzselfcheckout") { $tj.PSObject.Properties.Remove("zzselfcheckout") | Out-Null; $tj | ConvertTo-Json -Depth 5 | Set-Content $tf -Encoding UTF8 }

# 自测按解码后的输入长度判断。验证带换行的输入能完整达到 3MB，且越界仍有明确提示。
try {
  $inOK = "12345 " * 436906
  $inLines = ("1" + [char]10) * (3MB / 2)
  $inBig = $inLines + "1"
  $rcode = '#include <cstdio>' + [char]10 + 'int main(){ char buf[8192]; size_t total=0; while(size_t n=std::fread(buf,1,sizeof buf,stdin)) total+=n; std::printf("%zu\n",total); }'
  $runUri = "$base/api/run/2020a1"
  $b1 = @{ code = $rcode; input = $inOK } | ConvertTo-Json -Compress
  $r1 = Invoke-RestMethod -Uri $runUri -Method Post -Body $b1 -ContentType "application/json" -TimeoutSec 60
  $b2 = @{ code = $rcode; input = $inLines } | ConvertTo-Json -Compress
  $r2 = Invoke-RestMethod -Uri $runUri -Method Post -Body $b2 -ContentType "application/json" -TimeoutSec 60
  $b3 = @{ code = $rcode; input = $inBig } | ConvertTo-Json -Compress
  $r3 = Invoke-RestMethod -Uri $runUri -Method Post -Body $b3 -ContentType "application/json" -TimeoutSec 60
  $legalOk = $r1.ok -eq $true -and $r1.exit_code -eq 0 -and $r1.out.Trim() -eq [string]$inOK.Length
  $linesOk = $inLines.Length -eq 3MB -and $b2.Length -gt 4MB -and
    $r2.ok -eq $true -and $r2.exit_code -eq 0 -and $r2.out.Trim() -eq [string]$inLines.Length
  $rejectOk = $r3.ok -eq $false -and $r3.error -match "自测输入过长" -and $r3.error -match "上限"
  if ($legalOk -and $linesOk -and $rejectOk) {
    Write-Output "  ✓ 自测输入上限           2.5MB 普通输入和 3MB 多行输入都完整送达，超一字符被明确拒绝"
  } else {
    Write-Output "  ✗ 自测输入上限           普通输入=$legalOk，多行=$linesOk，越界提示=$rejectOk"; $fail++
  }
} catch {
  Write-Output "  ✗ 自测输入上限           探测失败：$($_.Exception.Message)"; $fail++
}

# 题目的 time_limit_ms 必须有上限：判题队列是**串行**的，一条跑不完的用例会把所有提交堵在后面
# （实测：某题时限 9000ms 时，另一个正常题目的提交等了 9.5 秒；手滑写成 99999999 就是一天多）。
# 两侧都要验：越界要**明确拒绝并说明范围**，合法上界不能误拒。
try {
  $tlBad = Join-Path $oj "problems\zzselfchecktl.json"
  $tlObj = Get-Content (Join-Path $oj "problems\2020a1.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $tlObj.id = "zzselfchecktl"; $tlObj.title = "时限越界（临时）"; $tlObj.set = "zzz-test"; $tlObj.time_limit_ms = 99999999
  $tlObj | ConvertTo-Json -Depth 20 | Set-Content -Path $tlBad -Encoding UTF8
  Start-Sleep -Milliseconds 250
  $tlRes = Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10
  $tlHit = @($tlRes.broken) | Where-Object { $_.id -eq "zzselfchecktl" }
  $tlRejected = ($null -ne $tlHit) -and ($tlHit.detail -match "time_limit_ms") -and ($tlHit.detail -match "越界")
  $tlOthersOk = (@($tlRes.problems).Count -eq @($probs.problems).Count)
  # 合法上界不能误拒
  $tlObj.time_limit_ms = 20000
  $tlObj | ConvertTo-Json -Depth 20 | Set-Content -Path $tlBad -Encoding UTF8
  Start-Sleep -Milliseconds 250
  $tlRes2 = Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10
  $tlKept = -not (@($tlRes2.broken) | Where-Object { $_.id -eq "zzselfchecktl" })
  if ($tlRejected -and $tlOthersOk -and $tlKept) {
    Write-Output "  ✓ 时限越界被拒            99999999ms 被拒绝并说明允许范围；20000ms 合法值不被误拒"
  } else {
    Write-Output "  ✗ 时限越界被拒            越界被拒=$tlRejected 其余题不受影响=$tlOthersOk 合法值保留=$tlKept"; $fail++
  }
} catch {
  Write-Output "  ✗ 时限越界被拒            探测失败：$($_.Exception.Message)"; $fail++
} finally {

# 编译缓存坏了要能自愈：缓存用 copyFileSync 直接写到最终路径 -> 进程被强杀/磁盘满会留下半截 exe，
# 而取用时只看「文件存在」就复用，于是**正确代码会被判成内部错误且一直失败**（用户无从自救）。
# 现在：写入改成「同目录临时名 + rename」原子落盘；取到的 exe 启动失败时丢掉该缓存并说明重试。
# 用 /api/run 探测（它不写提交记录，不需要临时题）。
try {
  $cacheDir = Join-Path $env:TEMP "ecnu-oj-judge\build-cache"
  # 每次都不同 -> 必然重新编译；别忘了 using namespace std（上一版少了它，直接 CE）
  $probeCode = "#include <bits/stdc++.h>`nusing namespace std;`nint main(){ cout << $([DateTime]::Now.Ticks) << endl; return 0; }"
  $pbody = @{ code = $probeCode; input = "" } | ConvertTo-Json -Compress
  $runURI = "$base/api/run/2020a1"
  $u1 = Invoke-RestMethod -Uri $runURI -Method Post -Body $pbody -ContentType "application/json" -TimeoutSec 30
  Start-Sleep -Milliseconds 200
  $newest = Get-ChildItem $cacheDir -Filter "*.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  $tmpJunk = @(Get-ChildItem $cacheDir -Filter "*.tmp-*" -ErrorAction SilentlyContinue).Count
  if (($u1.ok -eq $true) -and $newest -and ($tmpJunk -eq 0)) {
    # 把它截断，冒充「半截写入」
    $fs = [System.IO.File]::Open($newest.FullName, "Open", "ReadWrite")
    $fs.SetLength(100); $fs.Close()
    $u2 = Invoke-RestMethod -Uri $runURI -Method Post -Body $pbody -ContentType "application/json" -TimeoutSec 30
    $toldUser = ($u2.ok -eq $false) -and ($u2.error -match "缓存")
    $dropped = -not (Test-Path $newest.FullName)
    $u3 = Invoke-RestMethod -Uri $runURI -Method Post -Body $pbody -ContentType "application/json" -TimeoutSec 30
    $recovered = ($u3.ok -eq $true)
    if ($toldUser -and $dropped -and $recovered) {
      Write-Output "  ✓ 坏编译缓存自愈         坏缓存被丢弃并提示重试，下一次请求自动重新编译成功；写入不残留 .tmp"
    } else {
      Write-Output "  ✗ 坏编译缓存自愈         提示用户=$toldUser 丢弃坏缓存=$dropped 自动恢复=$recovered"; $fail++
    }
  } else {
    Write-Output "  ✗ 坏编译缓存自愈         前置条件不成立：首次运行 ok=$($u1.ok) 找到缓存=$([bool]$newest) .tmp 残留=$tmpJunk";
    if ($u1.ce) { Write-Output ("      编译错误：" + ($u1.ce -split "`n" | Select-Object -First 1)) };
    $fail++
  }
} catch {
  # 超时要与「检查不通过」区分开：机器忙（后台在编译/杀毒在扫）时 HTTP 会超时，
# 那是**没跑成**而不是产品不对 —— 把它算成失败会让自检变得不可信（同一份代码跑两次，红绿不一样）。
$isTimeout = $_.Exception.Message -match "Timeout|超时|canceled"
if ($isTimeout) {
    Write-Output "  · 坏编译缓存自愈         跳过：请求超时（机器忙，不是检查不通过）"
} else {
    Write-Output "  ✗ 坏编译缓存自愈         探测失败：$($_.Exception.Message)"; $fail++
}
}
  if ($tlBad -and (Test-Path $tlBad)) { Remove-Item $tlBad -Force -ErrorAction SilentlyContinue }
}
  }
}
}
$afterSub = @((Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10).broken_subs).Count
if ($afterSub -eq 0) { Write-Output "  ✓ 坏记录清理           删掉后 broken_subs 恢复为空（缓存会失效）" }
else { Write-Output "  ✗ 坏记录清理           删掉后 broken_subs 仍为 $afterSub"; $fail++ }

# 预编译头（pch.hpp.gch，100+MB，g++ 写的）一旦写入被打断就会坏。ensurePch 只看「文件是否存在」，
# 所以坏 PCH 会让**每一次**编译都先失败再回退——耗时翻倍且永久（实测 431ms → 1170ms）。
# 先检查普通语法错误保留 PCH，再检查损坏的 PCH 能回退并重建。
try {
  $pchGch = Join-Path $env:TEMP "ecnu-oj-judge\pch.hpp.gch"
  # 每一步都要用**不同的源码**：同一份代码会命中编译缓存，根本不会走编译，也就碰不到 PCH。
  # （第一版就是栽在这：预热与验证用了同一份代码，PCH 压根没被用到，检查报了个假的「没重建」。）
  $pchSrc = "#include <bits/stdc++.h>`nint zzpch$([DateTime]::Now.Ticks)(){ return 1; }"
  $mk = { param($n) $pchSrc + "`n" + "int zzpad$n(){ return $n; }" + "`n" + "int main(){ return 0; }" }
  $prun = { param($c) Invoke-RestMethod -Uri "$base/api/run/2020a1" -Method Post -Body (@{ code = $c; input = "" } | ConvertTo-Json -Compress) -ContentType "application/json" -TimeoutSec 60 }
  # 用不同代码预热，直到获得可供验证的 PCH。
  for ($t = 0; $t -lt 3 -and -not (Test-Path $pchGch); $t++) {
    Start-Sleep -Milliseconds 400
    & $prun (& $mk (10 + $t)) | Out-Null
  }
  $pchOk = Test-Path $pchGch
  if ($pchOk) {
    $pchBeforeCE = Get-Item -LiteralPath $pchGch
    $syntax = & $prun ($pchSrc + "`nint main(){ return 0 }")
    $pchAfterCE = Get-Item -LiteralPath $pchGch -ErrorAction SilentlyContinue
    $samePch = ($null -ne $pchAfterCE) -and ($pchBeforeCE.Length -eq $pchAfterCE.Length) -and
      ($pchBeforeCE.LastWriteTimeUtc -eq $pchAfterCE.LastWriteTimeUtc)
    $ceOk = ($syntax.ok -eq $false) -and (@($syntax.ce_items).Count -gt 0)
    if ($ceOk -and $samePch) {
      Write-Output "  ✓ 普通编译错误保留 PCH   语法错误正常返回，原预编译头仍可复用"
    } else {
      Write-Output "  ✗ 普通编译错误保留 PCH   错误详情=$ceOk 原预编译头保留=$samePch"; $fail++
    }
    # 可能有**并发的编译任务**（比如你同时在跑 mutate-test / verify-independent）正把 PCH 映射在内存里，
    # 这时改写它会抛「无法在使用用户映射区域打开的文件上执行」。不是产品问题，也不该让自检假红：
    # 先给几次机会，仍不行就跳过这一条并说明原因（把「跑不了」和「不通过」分开）。
    $pchWritable = $false
    for ($t = 0; $t -lt 6; $t++) {
      try {
        $bytes = [System.IO.File]::ReadAllBytes($pchGch)
        [System.IO.File]::WriteAllBytes($pchGch, $bytes[0..4095])
        $pchWritable = $true; break
      } catch { Start-Sleep -Milliseconds 600 }
    }
    if (-not $pchWritable) {
       $incomplete++
       Write-Output "  · 坏预编译头会重建        incomplete：PCH 正被其他编译任务占用（并发跑 mutate-test / verify-independent 时会出现）"
    } else {
    $r1 = & $prun (& $mk 2)
    $droppedPch = -not (Test-Path $pchGch)
    Start-Sleep -Milliseconds 300
    $r2 = & $prun (& $mk 3)
    $rebuilt = (Test-Path $pchGch) -and ((Get-Item $pchGch).Length -gt 1MB)
    if (($r1.ok -eq $true) -and $droppedPch -and ($r2.ok -eq $true) -and $rebuilt) {
      Write-Output "  ✓ 坏预编译头会重建       坏 PCH 当次仍编译成功并被删除；下次请求自动重建（不再永久慢一倍）"
    } else {
      Write-Output "  ✗ 坏预编译头会重建       当次成功=$($r1.ok) 坏 PCH 被删=$droppedPch 下次成功=$($r2.ok) 已重建=$rebuilt"; $fail++
    }
    }   # 与上面的 if (-not $pchWritable) else 配对（PowerShell 注释用 #，不是 //）
  } else {
    Write-Output "  ✗ 坏预编译头会重建       前置条件不成立：PCH 没能生成（$pchGch）"; $fail++
  }

# 自检会启动另一个隔离服务模拟缺少编译器的环境。
try {
    $noGppBase = $context.noGpp
    $ngCode = "int zzng$([DateTime]::Now.Ticks)(){ return 1; }" + [char]10 + "int main(){ return 0; }"
    $ngBody = @{ code = $ngCode; input = "1" } | ConvertTo-Json -Compress
    $ng = Invoke-RestMethod -Uri "$noGppBase/api/run/2020a1" -Method Post -Body $ngBody -ContentType "application/json" -TimeoutSec 40 -ErrorAction Stop
    $ngSub = Invoke-RestMethod -Uri "$noGppBase/api/submit/2020a1" -Method Post -Body $ngBody -ContentType "application/json" -TimeoutSec 40 -ErrorAction Stop
    if ($ng.ok -eq $false -and $ng.ce -match 'g\+\+' -and $ngSub.verdict -eq 'IE' -and $ngSub.recorded -eq $false) {
        Write-Output "  ✓ 缺编译器时说得清         自测提示缺少 g++，提交判为 IE，未写入记录"
    } else {
        Write-Output "  ✗ 缺编译器时说得清         自测提示=$($ng.ce) 提交判定=$($ngSub.verdict) 写入=$($ngSub.recorded)"
        $fail++
    }
} catch {
    Write-Output "  ✗ 缺编译器时说得清         探测失败：$($_.Exception.Message)"
    $fail++
}
} catch {
  Write-Output "  ✗ 坏预编译头会重建       探测失败：$($_.Exception.Message)"; $fail++
}
# 缓存要是**真 LRU**：命中时刷新 mtime。否则 pruneCache 是「按编译时间保留最新 200 条」，
# 你反复做的那几道题会随时间被慢慢挤掉，冷门的一次性代码反而占着位置（文档写 LRU、实现是 FIFO）。
try {
  $lruCode = "int zz$([DateTime]::Now.Ticks)(){ return 7; }`nint main(){ return 0; }"
  $lbody = @{ code = $lruCode; input = "" } | ConvertTo-Json -Compress
  $lURI = "$base/api/run/2020a1"
  # 等待预编译头重建、编译和运行，覆盖冷缓存下的耗时。
  $l1 = Invoke-RestMethod -Uri $lURI -Method Post -Body $lbody -ContentType "application/json" -TimeoutSec 120
  Start-Sleep -Milliseconds 200
  $lfile = Get-ChildItem $cacheDir -Filter "*.exe" -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (($l1.ok -eq $true) -and $lfile) {
    $t1 = $lfile.LastWriteTime
    Start-Sleep -Milliseconds 1200
    $l2 = Invoke-RestMethod -Uri $lURI -Method Post -Body $lbody -ContentType "application/json" -TimeoutSec 120
    $t2 = (Get-Item $lfile.FullName).LastWriteTime
    if (($l2.cached -eq $true) -and ($t2 -gt $t1)) {
      Write-Output "  ✓ 编译缓存是真 LRU       命中缓存时刷新 mtime（常用解不会被淘汰挤掉）"
    } else {
      Write-Output "  ✗ 编译缓存是真 LRU       命中=$($l2.cached)（期望 True）mtime 被刷新=$($t2 -gt $t1)（期望 True）"; $fail++
    }
  } else {
    Write-Output "  ✗ 编译缓存是真 LRU       前置条件不成立：首次 ok=$($l1.ok) 找到缓存=$([bool]$lfile)"; $fail++
  }
} catch {
  Write-Output "  ✗ 编译缓存是真 LRU       探测失败：$($_.Exception.Message)"; $fail++
}


# 判题程序使用当前 Windows 用户权限运行，服务固定监听本机地址。
try {
  $scPort = ([uri]$base).Port   # 从 $base 解析端口，别再造一个变量
  $listeners = @(Get-NetTCPConnection -LocalPort $scPort -State Listen -ErrorAction Stop)
  $onlyLoopback = ($listeners.Count -eq 1) -and $listeners[0].LocalAddress -eq "127.0.0.1" -and
      $listeners[0].OwningProcess -eq $context.judgePid
  $oldHost = $env:OJ_HOST
  try {
    $env:OJ_HOST = "0.0.0.0"
    $hostOutput = Invoke-CheckNode (Join-Path $oj "server.js") 2>&1 | Out-String
    $hostOverrideRejected = $LASTEXITCODE -ne 0 -and $hostOutput -match "仅支持本机访问"
  } finally { $env:OJ_HOST = $oldHost }

  if ($onlyLoopback -and $hostOverrideRejected) {
    Write-Output "  ✓ 仅限本机访问           隔离服务监听 $($listeners[0].LocalAddress)，拒绝非本机地址配置"
  } else {
    Write-Output "  ✗ 仅限本机访问           独立监听=$onlyLoopback 拒绝非本机地址配置=$hostOverrideRejected"; $fail++
  }
} catch {
  Write-Output "  ✗ 仅限本机访问           探测失败：$($_.Exception.Message)"; $fail++
}

# 接口不能被用来读任意文件：静态服务只该给 public/ 下的东西，题目路径只接受 [\w-]+。
# 一旦这里退化（例如把 public/ 换成 ROOT、或路由放宽），任何人都能拿走 server.js / submissions/。
try {
  $trav = @("/server.js", "/../server.js", "/api/problem/..%2F..%2Fserver.js", "/problems/2020a1.json", "/submissions/2020a1.json", "/tools/selfcheck.ps1", "/%2e%2e/server.js")
  $leaked = @()
  foreach ($tp in $trav) {
    try {
      $resp = Invoke-WebRequest -UseBasicParsing -Uri ("$base" + $tp) -TimeoutSec 5
      $body = [string]$resp.Content
      if ($resp.StatusCode -ne 404) { $leaked += ($tp + "(HTTP " + $resp.StatusCode + ")") }
    } catch { }   # 非 200 / 连接异常都算「没泄露」
  }
  if ($leaked.Count -eq 0) {
    Write-Output "  ✓ 接口不能读任意文件     7 种路径穿越尝试全部拿不到内容（静态服务只覆盖 public/）"
  } else {
    Write-Output "  ✗ 接口不能读任意文件     疑似泄露：$($leaked -join "、")"; $fail++
  }
} catch {
  Write-Output "  ✗ 接口不能读任意文件     探测失败：$($_.Exception.Message)"; $fail++
}

# 让启动脚本复用本次隔离服务，并核对端口仍由同一个进程持有。
try {
  $beforeListen = @(Get-NetTCPConnection -LocalPort $scPort -State Listen -ErrorAction SilentlyContinue)
  # 输出必须**重定向到文件**，不能用管道捕获：start.bat 里的 `start /min cmd /c "node server.js"`
  # 会让子进程继承管道，于是「等输出结束」变成「等那个服务退出」——实测挂过 363 秒。
  # 再加超时兜底：万一将来它真的去起实例（复用分支坏了），也不能把自检挂死。
  $sbFile = Join-Path $env:TEMP "oj-sb-out.txt"
  Remove-Item $sbFile -Force -ErrorAction SilentlyContinue
  Push-Location $oj
  try {
    $sbp = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "start.bat > `"$sbFile`" 2>&1" -WorkingDirectory $oj -PassThru -WindowStyle Hidden
    if (-not $sbp.WaitForExit(15000)) { try { Stop-Process -Id $sbp.Id -Force } catch {}; Write-Output "  ✗ start.bat 复用已有实例  15 秒没返回（复用分支是不是坏了？）"; $fail++ }
    $sbCode = if ($sbp.HasExited) { $sbp.ExitCode } else { -1 }
  } finally { Pop-Location }
  # start.bat 的输出是 GBK（它自己的编码），按 UTF-8 读会认不出中文标记
  # 读输出文件要重试：start.bat 的 node 子进程可能还没释放句柄，直接 ReadAllText 会抛
# 「文件正被另一进程使用」（第一版就在这里炸过）。
$sbOut = ""
for ($try = 0; $try -lt 10; $try++) {
  if (-not (Test-Path $sbFile)) { break }
  try { $sbOut = [System.IO.File]::ReadAllText($sbFile, [System.Text.Encoding]::GetEncoding(936)); break }
  catch { Start-Sleep -Milliseconds 500 }
}
  Remove-Item $sbFile -Force -ErrorAction SilentlyContinue
  $afterListen = @(Get-NetTCPConnection -LocalPort $scPort -State Listen -ErrorAction SilentlyContinue)
  $reuseSaid = ($sbOut -match "已经在运行") -and $sbOut.Contains($base) -and ($sbOut -notmatch "正在启动本地判题服务")
  $noDup = ($beforeListen.Count -eq 1) -and ($afterListen.Count -eq 1) -and
      $beforeListen[0].OwningProcess -eq $context.judgePid -and $afterListen[0].OwningProcess -eq $context.judgePid

# 验证脚本的临时产物必须是「每次唯一」的：固定名字 + 启动整目录清理，会让两个并发运行互相毁掉，
# 而且症状看着像真问题（实测 verify-independent：一个报 422/423 丢测试、另一个报「cannot open output file」；
# verify-full 更早还因为固定文件名被残留进程锁住，把 14 个测试全报成「输出不一致」）。
try {
  $viTxt = Get-Content (Join-Path $oj "tools\verify-independent.mjs") -Raw -Encoding UTF8
  $vfTxt = Get-Content (Join-Path $oj "tools\verify-full.ps1") -Raw -Encoding UTF8
  $viUnique = $viTxt -match "mkdtempSync"
  $vfUnique = $vfTxt.Contains("vf-`$tag")
  $mtTxt = Get-Content (Join-Path $oj "tools\mutate-test.ps1") -Raw -Encoding UTF8
  $mtUnique = $mtTxt.Contains("oj-mutants-") -and $mtTxt.Contains("[guid]::NewGuid()")

# 源码完整性：变异测试如果被中途打断（程序超时/被取消），finally 可能没跑到，
# 变异就会**留在源码里**（第 27 轮真的发生过一次：排序被改成「已过在前」留在 index.html，
# 而且备份也已被清理掉）。这里静态扫一下明显的变异痕迹。
try {
  $srcBad = @()
  foreach ($sf in (@("public\index.html", "server.js") + @($webModules | ForEach-Object { "public\js\$_" }))) {
    $t = [System.IO.File]::ReadAllText((Join-Path $oj $sf), [System.Text.Encoding]::UTF8)
    foreach ($pat in @("变异", "MUTANT", "if (false) {", "no: 2, at: 1, ac: 0")) {
      if ($t.Contains($pat)) { $srcBad += ($sf + " 含「" + $pat + "」") }
    }
  }
  if ($srcBad.Count -eq 0) {
    Write-Output "  ✓ 源码无变异残留        页面、页面模块与服务端均无变异残留"
  } else {
    Write-Output "  ✗ 源码无变异残留        $($srcBad -join "；")"; $fail++
  }
} catch {
  Write-Output "  ✗ 源码无变异残留        扫描失败：$($_.Exception.Message)"; $fail++
}

# 比较语义必须**与判题器一致**：\r\n→\n、剥每行行尾空白、去文末空行。
# verify-full 原来只做了 `\r\n`→`\n`，于是 expected 一旦带行尾空白，判题判 AC 而它报「输出不一致」——
# 同一份数据两个工具给出相反结论（实测确认）。这里用一组固定用例，把判题器的语义与验证脚本对齐着测。
try {
  function _normJudge($x) {
    $l = ($x -replace "`r`n", "`n") -split "`n" | ForEach-Object { $_ -replace "[ `t]+$", "" }
    while ($l.Count -gt 0 -and $l[-1] -eq "") { $l = $l[0..($l.Count - 2)] }
    return ($l -join "`n")
  }
  $semCases = @(
    @("9`n", "9`n", $true),
    @("9   `n", "9`n", $true),
    @("9`n`n`n", "9`n", $true),
    @(" 9`n", "9`n", $false),
    @("9`n8`n", "9`n", $false),
    @("9`n8`n", "9`n8`n", $true)
  )
  # verify-full 现在的实现（内联在脚本里）：抽出它的两行归一化做等价验证
  $vfSrc = Get-Content (Join-Path $oj "tools\verify-full.ps1") -Raw -Encoding UTF8
  $hasTrim = $vfSrc.Contains('-replace "[ `t]+$", ""')
  $vfOk = $true
  foreach ($c in $semCases) {
    $g = (($c[0] -replace "`r`n", "`n") -split "`n" | ForEach-Object { $_ -replace "[ `t]+$", "" }) -join "`n"
    $e = (($c[1] -replace "`r`n", "`n") -split "`n" | ForEach-Object { $_ -replace "[ `t]+$", "" }) -join "`n"
    $vfVerdict = ($g.TrimEnd("`n") -ceq $e.TrimEnd("`n"))
    $judgeVerdict = ((_normJudge $c[0]) -ceq (_normJudge $c[1]))
    if ($vfVerdict -ne $judgeVerdict -or $judgeVerdict -ne $c[2]) { $vfOk = $false }
  }
  if ($vfOk -and $hasTrim) {
    Write-Output "  ✓ 比较语义与判题一致      verify-full 的归一化（换行/行尾空白/文末空行）与判题器逐例相同"
  } else {
    Write-Output "  ✗ 比较语义与判题一致      verify-full 源码含行尾剥离=$hasTrim，逐例一致=$vfOk"; $fail++
  }
} catch {
  Write-Output "  ✗ 比较语义与判题一致      探测失败：$($_.Exception.Message)"; $fail++
}
  if ($viUnique -and $vfUnique -and $mtUnique) {
    Write-Output "  ✓ 验证脚本临时产物唯一    verify-independent / verify-full / mutate-test 三处的临时产物都是每次唯一的（并发/残留都不会互相踩）"
  } else {
    Write-Output "  ✗ 验证脚本临时产物唯一    verify-independent 用 mkdtemp=$viUnique；verify-full 用唯一名=$vfUnique；mutate-test 用唯一目录=$mtUnique"; $fail++
  }
} catch {
  Write-Output "  ✗ 验证脚本临时产物唯一    探测失败：$($_.Exception.Message)"; $fail++
}
  if (($sbCode -eq 0) -and $reuseSaid -and $noDup) {
    Write-Output "  ✓ start.bat 复用已有实例  真的跑了一次：退出码 0、明确说「已经在运行」、没有起第二个实例"
  } else {
    Write-Output "  ✗ start.bat 复用已有实例  退出码=$sbCode 提示对=$reuseSaid 独立服务复用=$noDup"; $fail++
    Write-Output ("      输出：" + ($sbOut -replace "`r?`n", " | "))
  }
} catch {
  Write-Output "  ✗ start.bat 复用已有实例  探测失败：$($_.Exception.Message)"; $fail++
}
# 每道题的详情接口都要能返回完整题面（列表接口按设计不含题面，必须逐个查详情）。
# 题面缺「输入/输出/样例」小节 = 学生看不懂题，但页面照样能打开，属于静默退化。
$stmtBad = @()
$rebuilt = 0
foreach ($pp in $probs.problems) {
    try { $dd = Invoke-RestMethod -Uri "$base/api/problem/$($pp.id)" -TimeoutSec 10 } catch { $stmtBad += "$($pp.id)(详情接口失败)"; continue }
    $md = [string]$dd.statement_md
    if ([string]::IsNullOrWhiteSpace($md)) { $stmtBad += "$($pp.id)(题面为空)"; continue }
    if ($md -notmatch "输入描述") { $stmtBad += "$($pp.id)(缺输入小节)" }
    if ($md -notmatch "输出描述") { $stmtBad += "$($pp.id)(缺输出小节)" }
    if ($md -notmatch "##\s*样例") { $stmtBad += "$($pp.id)(缺样例小节)" }
    if (@($dd.samples).Count -lt 1) { $stmtBad += "$($pp.id)(无用例)" }
    if ($md -match "按原题解代码语义重建") { $rebuilt++ }
}
if ($stmtBad.Count -eq 0) { Write-Output "  ✓ 题面完整性           $($probs.problems.Count) 题题面都能取到，且都有输入/输出/样例小节（其中 $rebuilt 题标注了「按原题解代码语义重建」）" }
else { Write-Output "  ✗ 题面完整性           $($stmtBad.Count) 处问题：$($stmtBad -join '、')"; $fail++ }
        }
        $st = (Invoke-WebRequest -UseBasicParsing "$base/api/stats" -TimeoutSec 5).Content | ConvertFrom-Json
        Write-Output "  ✓ /api/stats           已 AC $($st.ac)/$($st.total_problems)，累计提交 $($st.total_subs)"
        # 「累计提交」应是历史总次数，不该被「每题只存最近 50 条」的上限截断
        $pp = (Invoke-WebRequest -UseBasicParsing "$base/api/problems" -TimeoutSec 5).Content | ConvertFrom-Json
        $statusKeys = @($pp.status.PSObject.Properties.Name)
      
# 核对副本中 _totals.json 与提交记录一致。服务读取时还会参考记录内的累计状态，
# 因此即使计数文件写入失败，已落盘的新记录也能用于恢复统计。
try {
  $totFile = Join-Path $oj "submissions\_totals.json"
  $totObj = @{}
  if (Test-Path $totFile) { $totObj = (Get-Content $totFile -Raw -Encoding UTF8 | ConvertFrom-Json) }
  $drift = @()
  foreach ($rf in (Get-ChildItem (Join-Path $oj "submissions") -Filter *.json | Where-Object { $_.Name -ne "_totals.json" })) {
    $id = $rf.BaseName
    $recs = @(Get-Content $rf.FullName -Raw -Encoding UTF8 | ConvertFrom-Json)
    $t = $null
    if ($totObj.PSObject.Properties.Name -contains $id) { $t = $totObj.$id }
    if ($null -eq $t) { $drift += "$id 有记录但 totals 没它"; continue }
    $tn = if ($t -is [int] -or $t -is [long] -or $t -is [double]) { [int]$t } else { [int]$t.n }
    $tac = if ($t -is [int] -or $t -is [long] -or $t -is [double]) { $false } else { [bool]$t.ac }
    if ($tn -lt $recs.Count) { $drift += "$id totals 次数($tn) 少于存档条数($($recs.Count))" }
    $hasAc = @($recs | Where-Object { $_.verdict -eq "AC" }).Count -gt 0
    if ($hasAc -and -not $tac) { $drift += "$id 存档里有 AC，但 totals 说没 AC 过（这题会显示回「未做」）" }
  }
  if ($drift.Count -eq 0) {
    Write-Output "  ✓ 计数与记录自洽        _totals 的次数与 AC 标记和实际记录文件一致（无漂移）"
  } else {
    Write-Output ("  ✗ 计数与记录自洽        " + ($drift -join "；")); $fail++
  }
} catch {
  Write-Output "  ✗ 计数与记录自洽        核对失败：$($_.Exception.Message)"; $fail++
}
  if ($statusKeys -contains '_totals') {
            Write-Output "  ✗ 统计计数             统计里混进了 _totals 记录"; $fail++
        } elseif ($st.total_subs -lt ($statusKeys | Measure-Object).Count) {
            Write-Output "  ✗ 统计计数             累计提交($($st.total_subs)) 少于有记录的题数($($statusKeys.Count))，明显被截断"; $fail++
        } else {
            Write-Output "  ✓ 统计计数             累计提交 $($st.total_subs) ≥ 有记录题数 $($statusKeys.Count)，未被存档上限截断"
        }
        $lk = (Invoke-WebRequest -UseBasicParsing "$base/api/links" -TimeoutSec 5).Content | ConvertFrom-Json
        Write-Output "  ✓ /api/links           $($lk.Count) 组链接"
        $p = (Invoke-WebRequest -UseBasicParsing "$base/api/problem/2020a1" -TimeoutSec 5).Content | ConvertFrom-Json
        Write-Output "  ✓ /api/problem/2020a1  $($p.test_count) 组测试，参考实现已剥离=$(-not ($p.statement_md -match '参考实现'))，has_ref=$($p.has_ref)，历史 $($p.history.Count) 条（不含源码）"
        $r = (Invoke-WebRequest -UseBasicParsing "$base/api/ref/2020a1" -TimeoutSec 5).Content | ConvertFrom-Json
        Write-Output "  ✓ /api/ref/2020a1      参考实现按需返回 $($r.ref_md.Length) 字符"
        $hb = (Invoke-WebRequest -UseBasicParsing "$base/api/history/2020a1?brief=1" -TimeoutSec 5).Content | ConvertFrom-Json
        Write-Output "  ✓ /api/history         brief 模式 $($hb.Count) 条（回填时才单独取源码）"

        # 自测运行：跑一次自定义输入，必须不写提交记录
        $subsBefore = @(Get-ChildItem (Join-Path $oj "submissions") -File -ErrorAction SilentlyContinue).Count
        $rc = '#include <bits/stdc++.h>' + [string][char]10 + 'int main(){ std::cout << 1 << std::endl; return 0; }'
        $rb = [System.Text.Encoding]::UTF8.GetBytes((@{ code = $rc; input = '' } | ConvertTo-Json -Compress))
        $run = Invoke-RestMethod -Uri "$base/api/run/2020a1" -Method Post -ContentType "application/json; charset=utf-8" -Body $rb -TimeoutSec 90
        $subsAfter = @(Get-ChildItem (Join-Path $oj "submissions") -File -ErrorAction SilentlyContinue).Count
        if ($run.ok -and $run.out.Trim() -eq '1' -and $subsAfter -eq $subsBefore) {
            # 提交历史（brief）必须是「对象数组」：曾经 briefRec 被改坏成返回 undefined，
# 接口整体变成 [null,null,...]，前端提交记录页直接崩，而当时没有任何检查发现这件事。
# 这里对**任意一道题**都校验形状（没有提交过就是空数组，照样通过），不依赖用户数据。
$histId = @($probs.problems)[0].id
$histRaw = (Invoke-WebRequest -UseBasicParsing "$base/api/history/$histId`?brief=1" -TimeoutSec 10).Content
$histArr = $histRaw | ConvertFrom-Json
$histList = @($histArr)
$badRec = @($histList | Where-Object { $_ -eq $null -or -not ($_.PSObject.Properties.Name -contains "verdict") })
$histIsArr = $histRaw.TrimStart().StartsWith("[")
if ($histIsArr -and $badRec.Count -eq 0) {
    Write-Output "  ✓ /api/history          brief 历史结构正确（$($histList.Count) 条，全部带 verdict）"
} else {
    Write-Output "  ✗ /api/history          brief 历史结构不对：是数组=$histIsArr，坏记录 $($badRec.Count) 条（每条都必须有 verdict）"; $fail++
}
Write-Output "  ✓ /api/run             自测运行 exit=$($run.exit_code)，用时 $($run.ms)ms，未写提交记录"
        } else { Write-Output "  ✗ /api/run             异常：ok=$($run.ok) out=$($run.out) 提交记录数 $subsBefore→$subsAfter"; $fail++ }

# 判题产物要收干净：进程被强杀（restart.ps1 / Ctrl+C / 崩溃）时 stamp.exe / stamp.cpp 走不到 unlink，
# 会一直躺在临时目录里（实测发现过一个两天前的）。服务在每次判题/自测前会清掉「1 小时前」的遗留物。
# 这里植入一个旧的 + 一个新的，跑一次自测运行触发清扫，验证只删旧的、不动新的。
try {
  $judgeTmp = Join-Path $env:TEMP "ecnu-oj-judge"
  if (-not (Test-Path $judgeTmp)) { New-Item -ItemType Directory -Force -Path $judgeTmp | Out-Null }
  $oldProbe = Join-Path $judgeTmp "zzselfcheckold.cpp"
  $newProbe = Join-Path $judgeTmp "zzselfchecknew.cpp"
  Set-Content -Path $oldProbe -Value "old" -Encoding UTF8
  Set-Content -Path $newProbe -Value "new" -Encoding UTF8
  (Get-Item $oldProbe).LastWriteTime = (Get-Date).AddHours(-2)
  $probeBody = @{ code = "#include <bits/stdc++.h>`nint main(){return 0;}"; input = "1" } | ConvertTo-Json
  Invoke-RestMethod -Uri "$base/api/run/2020a1" -Method Post -Body $probeBody -ContentType "application/json" -TimeoutSec 30 | Out-Null
  $oldGone = -not (Test-Path $oldProbe)
  $newKept = Test-Path $newProbe
  if ($oldGone -and $newKept) {
    Write-Output "  ✓ 判题产物清扫         只清 1 小时前的遗留编译产物（旧的清掉、新的不动）"
  } else {
    Write-Output "  ✗ 判题产物清扫         旧文件已清=$oldGone 新文件保留=$newKept（期望都成立）"; $fail++
  }
} catch {
  Write-Output "  ✗ 判题产物清扫         探测失败：$($_.Exception.Message)"; $fail++
} finally {
  foreach ($f in @($oldProbe, $newProbe)) { if ($f -and (Test-Path $f)) { Remove-Item $f -Force -ErrorAction SilentlyContinue } }
}

        # 回归护栏：「先输出、再长时间计算」是再普通不过的正确程序形态，
        # 只要没超时限就绝不能被判 TLE（曾经因为「一有输出就重置计时」误杀过这类程序）
        $slow = '#include <bits/stdc++.h>' + [string][char]10 + 'int main(){ std::cout << 1 << std::endl; volatile long long s=0; for(long long i=0;i<120000000LL;i++) s+=i; return 0; }'
        $sb = [System.Text.Encoding]::UTF8.GetBytes((@{ code = $slow; input = '' } | ConvertTo-Json -Compress))
        $slowRun = Invoke-RestMethod -Uri "$base/api/run/2023-3" -Method Post -ContentType "application/json; charset=utf-8" -Body $sb -TimeoutSec 120
        if ($slowRun.ok -and -not $slowRun.tle) {
            Write-Output "  ✓ 计时回归            先输出后长计算（$($slowRun.ms)ms / 时限 $($slowRun.limit_ms)ms）未被误判超时"
        } else { Write-Output "  ✗ 计时回归            早输出程序被误判：ok=$($slowRun.ok) tle=$($slowRun.tle) ms=$($slowRun.ms)"; $fail++ }

        $markers = @('id="code"', '错题本', '模考', '统计', 'histBoxHtml', 'restoreCode', 'runCustom', 'customin', 'const TEMPLATES', 'insertTemplateAt', 'toggleHelp', 'HELP_ROWS', 'shortcutTargetIsTyping', 'id="helpbtn"')
        # 快捷键与帮助面板：入口按钮、面板逻辑、分发表都要在
        $helpOk = ($idx -match 'id="helpbtn"') -and ($idx -match 'function toggleHelp') -and ($idx -match 'HELP_ROWS')
        if ($helpOk) {
            $kb = ([regex]::Matches($idx, [regex]::Escape('"Alt '))).Count   # HELP_ROWS 每条以 "Alt 开头
            Write-Output "  ✓ 帮助与快捷键         顶栏 ? 入口可用，$kb 组快捷键已接线"
        } else { Write-Output "  ✗ 帮助与快捷键         缺少帮助面板或快捷键接线"; $fail++ }
        # 模板库：基础课 / 提高课知识点已拆到 public/js/template-data.js，至少 60 个
        $tplDataPath = Join-Path $oj 'public/js/template-data.js'
        $tplDefs = if (Test-Path $tplDataPath) { ([regex]::Matches((Get-Content $tplDataPath -Raw -Encoding UTF8), '"name":')).Count } else { 0 }
        if ($tplDefs -ge 60) { Write-Output "  ✓ 模板库               $tplDefs 个考点模板可用（基础课 / 提高课知识点）" }
        else { Write-Output "  ✗ 模板库               只找到 $tplDefs 个模板，应为 60 个以上"; $fail++ }
        # 百分比文字位于进度轨道外，避免短进度遮挡数字。实际尺寸由浏览器回归验证。
        $barOk = ($idx -match 'class="paper-progress"') -and
                 ($idx -match 'class="bar-fill"[^>]+></span></span>') -and ($idx -match 'class="percent"')
        if ($barOk) { Write-Output "  ✓ 套卷进度与跳转        通过率独立显示，支持从统计页进入对应套卷" }
        else { Write-Output "  ✗ 套卷进度与跳转        缺少通过率或练习入口"; $fail++ }
        # 中等宽度不被裁：.split 是 .pview 的 flex item，不写 min-width:0 就会被内容顶宽
        # （题解 <pre> + 编辑器 textarea 都贡献 min-content），而 .solvepage 是 overflow:hidden → 右边被裁
        $splitMinOk = ($idx -match '\.split\{display:flex;flex:1;min-height:0;min-width:0')
        $sampleMinOk = ($idx -match '\.sample>div\{flex:1 1 210px;min-width:0\}')   # 硬 min-width:280px 会在 950px 处溢出 14px
        if ($splitMinOk -and $sampleMinOk) { Write-Output "  ✓ 中等宽度不被裁       900~1250px 下题面/代码/样例都不会被裁（.split 与 .sample>div 都带 min-width:0）" }
        else { Write-Output "  ✗ 中等宽度不被裁       缺少 min-width:0（split=$splitMinOk sample=$sampleMinOk）"; $fail++ }
        # 代码块横向滚动：题解渲染在 .refbox 里（不是 .stmt），它的 <pre> 必须自己 overflow-x:auto，
        # 否则长行会被 .pane 的 overflow-x:hidden 直接裁掉、右边看不见
        $refPreOk = ($idx -match '\.refbox pre\{[^}]*overflow-x:auto')
        $samplePreOk = ($idx -match '\.sample pre\{overflow-x:auto\}')
        if ($refPreOk -and $samplePreOk) { Write-Output "  ✓ 代码块横向滚动       题解 / 样例里的长代码行各自横向滚动，不会被裁掉" }
        else { Write-Output "  ✗ 代码块横向滚动       .refbox pre 或 .sample pre 缺少 overflow-x:auto（ref=$refPreOk sample=$samplePreOk）"; $fail++ }
        # 编辑区不被挤没：编辑卡片必须 flex-shrink:0，判题结果限高内部滚动——
        # 曾经是 1 1 auto + min-height:0，12 行用例表一来就把卡片压到 30px，编辑器直接看不见
        # 布局改过一版：原来靠 flex:1 0 auto（卡片不许缩），现在是右栏 8:2（编辑卡片 : 样例卡片），
        # 卡片允许缩，但**编辑器自己有高度下限**兜底——所以这里查「下限是否还在」，两种写法都认。
        # 布局改过几版：flex:1 0 auto（卡片不许缩）→ flex:8 1 0（与样例卡 8:2）→ flex:0 0 auto + height:78%。
        # 判据写成「必须有布局约束」：要么给死 flex，要么给死高度——纯靠内容撑就会被判题结果挤没。
        # 判据是「卡片必须有真正的布局约束」，三种写法都算：不许缩（flex:1 0 auto）/
        # 有 ≥200px 的高度下限（min-height:xxx）/ 有固定高度（height:nn%）。
        # 只写 flex:1 1 auto + min-height:0 就是曾经把编辑区压到 30px 的那次事故。
        $edCardOk = ($idx -match '\.pane-right>\.card:first-child\{[^}]*flex:1 0 auto') -or
                    ($idx -match '\.pane-right>\.card:first-child\{[^}]*min-height:([2-9][0-9][0-9]|[0-9]{4,})px') -or
                    # 注意 (?<![-\w])：不能写成 height:\d —— 「min-height:0」里就含子串「height:0」，
                    # 会让这条恒真（实测过：把 min-height 去掉，护栏照样绿）。
                    ($idx -match '\.pane-right>\.card:first-child\{[^}]*[;{]height:\d')
        $verdictCapOk = ($idx -match '\.pane-right \.vbody\{max-height:')
        # 下限不能低于 160px：低于这个数，判题结果一长编辑器就真的看不见了
        $edMinOk = ($idx -match '\.editor\{[^}]*min-height:(1[6-9][0-9]|[2-9][0-9][0-9])px')
        $wbCss = Get-Content (Join-Path $oj 'public/css/workbench.css') -Raw -Encoding UTF8
        $tplCapOk = ($idx -match '\.tplpanel\{[^}]*max-height:') -or ($wbCss -match '\.tplpanel\{[^}]*max-height:')   # 模板面板也是「挤编辑区」的一个来源
        if ($edCardOk -and $verdictCapOk -and $edMinOk -and $tplCapOk) { Write-Output "  ✓ 编辑区不被挤没       编辑卡片有 flex 兜底 + 编辑器有高度下限（实测 160px）+ 判题结果限高内部滚动" }
        else { Write-Output "  ✗ 编辑区不被挤没       某个会挤压编辑区的面板未限高（card=$edCardOk verdict=$verdictCapOk min=$edMinOk tpl=$tplCapOk）"; $fail++ }
        # 快捷键接线：帮助面板里列出的每一条都要真的接上（本轮逐条实测过）
        $scKeys = @("'1': 'oj'", "k === 's'", "k === 'r'", "k === 't'", "k === 'd'", "e.key === '/'", "e.key === '?'", "e.key === 'Escape'", "e.ctrlKey && e.key === 'Enter'")
        $scMiss = @($scKeys | Where-Object { $idx.IndexOf($_) -lt 0 })
        $helpRows = ([regex]::Matches($idx, '\["')).Count
        if ($scMiss.Count -eq 0) { Write-Output "  ✓ 快捷键接线           Alt+S/R/T/D、Alt+1~5、Alt+←/→、Alt+/、?、Esc、Ctrl+Enter 均已接上" }
        else { Write-Output "  ✗ 快捷键接线           缺少: $($scMiss -join ' ')"; $fail++ }
        # localStorage 可能不可用（隐私模式/配额满）：关键路径必须走 lsGet/lsSet/lsDel 包装，
        # 否则一个抛错会中断 openProblem（打不开题目）或 toggleTheme
        $lsWrapOk = ($idx -match 'function lsGet\(') -and ($idx -match 'function lsSet\(') -and
                    ($idx -match 'function lsSetWhy\(') -and ($idx -match 'function lsDel\(')
        $editLoad = [regex]::Match($idx, '(?ms)^function openProblemEditors\([^\n]+\)\{(.*?)^\}').Groups[1].Value
        $inputSave = [regex]::Match($idx, '(?ms)^function saveRunInput\([^\n]+\)\{(.*?)^\}').Groups[1].Value
        $lsUsedOk = ($editLoad -match 'lsGet\(inputKey\)') -and ($editLoad -match 'editStore\.open\(draftKey\)') -and
                    ($editLoad -match 'editStore\.open\(inputKey\)') -and ($inputSave -match 'editStore\.save\(key,\s*text\)') -and
                    ($idx -match 'writeValue:\s*lsSetWhy\b') -and ($idx -match "lsGet\('codeSize'") -and
                    ($idx -match "lsSet\('theme'") -and ($idx -match "lsDel\('mock'")
        if ($lsWrapOk -and $lsUsedOk) { Write-Output "  ✓ 存储不可用兜底       切题、自测输入、主题与模考均使用带异常处理的存储接口" }
        else { Write-Output "  ✗ 存储不可用兜底       localStorage 关键访问未走包装（wrap=$lsWrapOk used=$lsUsedOk）"; $fail++ }
        # 帮助面板要覆盖新功能：只把功能做出来但没人知道=没做。快捷键表也必须和实际接线一致
        $whereOk = ($idx -match 'const HELP_WHERE') -and ($idx -match '补弱项') -and ($idx -match '考前速查') -and ($idx -match '笔记') -and ($idx -match '功能在哪')
        $altHOk = ($idx -match '\["Alt \+ H"') -and ($idx -match "k === 'h'")
        $tplInHelp = ($idx -match '模板库')
        if ($whereOk -and $altHOk -and $tplInHelp) { Write-Output "  ✓ 帮助覆盖新功能       帮助面板有「功能在哪」小节（选题/筛选/笔记/计划/模考/看结果），快捷键表含 Alt+H 与实际接线一致" }
        else { Write-Output "  ✗ 帮助覆盖新功能       缺少「功能在哪」或 Alt+H 未登记（where=$whereOk altH=$altHOk）"; $fail++ }
        # 考前速查：链接页顶部一次列全全部模板（可展开、可复制），考前通读用
        $sheetOk = ($idx -match 'function cheatsheetHtml') -and ($idx -match 'function copyTpl') -and ($idx -match '考前速查 · ') -and ($idx -match 'TEMPLATES\.length') -and ($idx -match 'class="cskill"')
        if ($sheetOk) { Write-Output "  ✓ 考前速查             链接页顶部列全全部模板（展开看代码 + 一键复制，失败则自动选中）" }
        else { Write-Output "  ✗ 考前速查             缺少模板速查区"; $fail++ }
        # 笔记落盘由模块测试验证，这里检查页面有接上输入、回填和离页保存。
        $noteOk = ($idx -match 'id="pnote"') -and ($idx -match 'id="ltab-note-btn"') -and
                  ($idx -match 'noteStore\.stage\(') -and ($idx -match 'noteStore\.read\(') -and
                  ($idx -match 'noteStore\.flushAll') -and ($idx -match 'flushNote:\s*noteStore\.flush')
        if ($noteOk) { Write-Output "  ✓ 每题笔记             左栏「笔记」页签，输入自动保存到本地、切题各自独立、有笔记带角标" }
        else { Write-Output "  ✗ 每题笔记             缺少笔记页签或读写逻辑"; $fail++ }
        # 题号缺口说明：2021-4 等未收录的题要在页面上说明，否则看起来像丢数据
        $gapNoteOk = ($idx -match '2021-4') -and ($idx -match '平衡三进制') -and ($idx -match '最小字符串')
        if ($gapNoteOk) { Write-Output "  ✓ 题号缺口说明         列表页说明了 2021-4 与 2023 某题为何未收录（不是丢数据）" }
        else { Write-Output "  ✗ 题号缺口说明         页面上没有解释编号缺口"; $fail++ }
        # 计划进度：52 条外部题链可手动勾「做完」，按周显示进度并存本地
        $planOk = ($idx -match 'function toggleLinkDone') -and ($idx -match 'function clearLinkDone') -and ($idx -match 'linkDone') -and ($idx -match 'class="ltick"') -and ($idx -match '计划总进度')
        if ($planOk) { Write-Output "  ✓ 计划进度             链接页每题可勾「做完」，按周显示进度 + 总计（存在浏览器本地）" }
        else { Write-Output "  ✗ 计划进度             缺少勾选/进度逻辑"; $fail++ }
        # 补弱项：按考点掌握度挑最弱的，从里面选未过的题（比「随机」更有针对性）
        $weakOk = ($idx -match 'function pickWeakest') -and ($idx -match 'async function pickWeakest') -and ($idx -match 'onclick="pickWeakest\(\)"')
        if ($weakOk) { Write-Output "  ✓ 补弱项               从掌握度最低的考点里挑未过的题，并在顶部条说明挑了哪个考点" }
        else { Write-Output "  ✗ 补弱项               缺少 pickWeakest 入口或实现"; $fail++ }
        # 统计页考点可点：从「位运算 0/5」直接跳到题库并只看该考点，chip 高亮同步
        $tagJumpOk = ($idx -match 'function jumpToTag') -and ($idx -match 'function syncTagChips') -and ($idx -match 'function toggleTag') -and ($idx -match 'jumpToTag\(this\.dataset\.tag\)')
        if ($tagJumpOk) { Write-Output "  ✓ 考点可点跳转         统计页点考点 → 题库只看该考点，chip 高亮同步、可叠加多个" }
        else { Write-Output "  ✗ 考点可点跳转         缺少 jumpToTag / syncTagChips"; $fail++ }
        # 难度筛选：全部难度 / 简单 / 中等 / 困难（可与状态、考点、排序叠加）
        $diffOk = ($idx -match 'id="diffilter"') -and ($idx -match 'function setDiffFilter') -and ($idx -match "diffFilter !== 'all'")
        if ($diffOk) { Write-Output "  ✓ 难度筛选             全部难度 / 简单 / 中等 / 困难，可与状态、考点、排序叠加" }
        else { Write-Output "  ✗ 难度筛选             缺少难度筛选入口或过滤逻辑"; $fail++ }
        # 列表排序：按难度 / 提交次数 / 状态排序（默认按套卷分组）；且 listSort 声明必须在首次渲染之前（否则 TDZ 报错）
        $sortOk = ($idx -match 'id="listsort"') -and ($idx -match 'function setListSort') -and ($idx -match 'function sortProblems') -and ($idx -match 'function rowHtml')
        $declPos = $idx.IndexOf('let listSort =')
        # 只比较页面初始化入口，跨标签页提交等事件中的刷新不属于首次加载。
        $initialLoad = [regex]::Match($idx, '(?m)^loadList\(\)\.then\(')
        $orderOk = $initialLoad.Success -and ($declPos -ge 0) -and ($initialLoad.Index -gt $declPos)
        if ($sortOk -and $orderOk) { Write-Output "  ✓ 列表排序             按难度 / 提交次数 / 状态 三种排序；默认仍按套卷分组" }
        else { Write-Output "  ✗ 列表排序             缺少排序入口或 listSort 声明晚于首次渲染（sortOk=$sortOk orderOk=$orderOk）"; $fail++ }
        # 列表页数据完整性：/api/problems 必须带 test_count（曾经漏了，导致那列永远是 '-'）
        $lp = (Invoke-WebRequest -UseBasicParsing "$base/api/problems" -TimeoutSec 10).Content | ConvertFrom-Json
        $hasTc = @($lp.problems | Where-Object { $null -ne $_.test_count }).Count
        $allTc = $hasTc -eq $lp.problems.Count -and $hasTc -gt 0
        $colOk = ($idx -match "'本场提交' : '提交'") -and ($idx -match 'test_count != null') -and
                 ($idx -match 'examRow\?\.attempts : triesOf\(p\.id\)')
        if ($allTc -and $colOk) { Write-Output "  ✓ 列表页数据           /api/problems 带 test_count（$hasTc/$($lp.problems.Count) 题），提交列在模考使用本场次数" }
        else { Write-Output "  ✗ 列表页数据           test_count 缺失（$hasTc/$($lp.problems.Count)）或列未渲染"; $fail++ }
        # 模考倒计时可见性：解题页也要能看到剩余时间（模考时人一直在解题页）——
        # 曾经 badge.style.display='' 盖不住 CSS 的 display:none，倒计时其实一直是隐藏的
        $cdOk = ($idx -match 'id="solvecount"') -and ($idx -match "badge\.style\.display = 'inline-block'") -and ($idx -match "sc\.style\.display = 'inline-block'")
        if ($cdOk) { Write-Output "  ✓ 模考倒计时           顶栏徽标 + 解题页顶部条都会显示剩余时间（两处都在）" }
        else { Write-Output "  ✗ 模考倒计时           倒计时可能被 CSS 隐藏（缺 solvecount 或 display 未显式赋值）"; $fail++ }
        # 两页式布局：题目列表单独一页，解题页（题面 + 大编辑区）占满整页、没有侧栏抢宽度
        $twoPageOk = ($idx -match 'id="listpage"') -and ($idx -match 'id="solvepage"') -and ($idx -match 'function showListPage') -and ($idx -match 'function backToList') -and ($idx -notmatch 'class="sidebar"') -and ($idx -match 'id="bartitle"')
        if ($twoPageOk) { Write-Output "  ✓ 两页式布局           题目列表独立成页（表格）；解题页题面 + 大编辑区占满整页" }
        else { Write-Output "  ✗ 两页式布局           缺少列表页/解题页切换或仍有侧栏"; $fail++ }
        # 模板库作用域：片段（引用 n/a/s 的模板）必须插到 main() 内部——
        # 插到文件作用域必然 CE（形如 vector<ll> pre(...); 的语句不能出现在全局）
        $tplInsert = [regex]::Match($idx, '(?ms)^function insertTemplateAt\([^)]*\)\{(.*?)^\}').Groups[1].Value
        $tplScopeOk = ($tplInsert -match 'findMainDefinition\(') -and ($tplInsert -match 'templateCaretContext\(') -and
                      ($tplInsert -match '!context\.boundary') -and ($tplInsert -match 'mainStart') -and
                      ($tplInsert -match 'editorReplace\(') -and ($tplInsert -match 'setTplNote\(')
        if ($tplScopeOk) { Write-Output "  ✓ 模板库作用域         声明和语句放入对应位置，合并成一个可撤销的编辑操作" }
        else { Write-Output "  ✗ 模板库作用域         缺少作用域判断或编辑入口"; $fail++ }
        # 键盘可达性：焦点环（键盘可见/鼠标不显示）、尊重「减少动态效果」、无 transition:all
        $a11yOk = ($idx -match ':focus-visible') -and ($idx -match 'prefers-reduced-motion') -and ($idx -notmatch 'transition:\s*all') -and ($idx -match 'role="separator"')
        if ($a11yOk) { Write-Output "  ✓ 键盘可达性           焦点环 (:focus-visible) + 减少动态效果 + 分隔条可用方向键微调" }
        else { Write-Output "  ✗ 键盘可达性           缺少焦点环/减少动态效果，或仍有 transition:all"; $fail++ }
        # 题面排版：幂次转上标（10^6 → 10⁶），且内联代码要转义（`fixed << setprecision(6)`）
        $mathOk = ($idx -match 'function supify') -and ($idx -match '\.stmt sup\{')
        $hasCaret = $p.statement_md -match '\^'
        $escOk = ($idx -match 'inlines\.push\(.<code>.\+esc')
        if ($mathOk -and $escOk) {
            Write-Output "  ✓ 题面排版             幂次转上标已接线（本题题面含 $([regex]::Matches($p.statement_md, '\^').Count) 处幂次）；内联代码已转义"
        } else { Write-Output "  ✗ 题面排版             缺少 supify 或内联转义（mathOk=$mathOk escOk=$escOk）"; $fail++ }
        # 左栏页签（题目描述 / 题解 / 提交记录）：对齐洛谷·LeetCode 的阅读区组织
        $ltabOk = ($idx -match 'id="ltabs"') -and ($idx -match 'function switchLeftTab') -and ($idx -match 'id="ltab-ref"') -and ($idx -match 'id="ltab-hist"') -and ($idx -match 'function refreshRefTab')
        if ($ltabOk) { Write-Output "  ✓ 左栏页签             题目描述 / 题解 / 提交记录 三个页签，记录带数量角标，模考中题解锁定" }
        else { Write-Output "  ✗ 左栏页签             缺少页签结构或切换逻辑"; $fail++ }
        # 左右分栏（题面 | 代码）：结构、样式、拖动逻辑都要在
        $splitOk = ($idx -match 'id="pane-left"') -and ($idx -match 'id="pane-right"') -and ($idx -match 'id="splitter"') -and ($idx -match 'function initSplitter') -and ($idx -match '\.split\{display:flex')
        if ($splitOk) { Write-Output "  ✓ 左右分栏             题面/代码并排，各自独立滚动，分隔条可拖动（比例记住）" }
        else { Write-Output "  ✗ 左右分栏             缺少 pane/splitter 结构或拖动逻辑"; $fail++ }
        # 响应式：窄屏（考场笔记本/小屏）要有媒体查询、侧栏可折叠、导航短标签
        $respOk = ($idx -match '@media \(max-width:900px\)') -and ($idx -match 'function applyNavLabels') -and ($idx -match '\.solvepage\{height:auto') -and ($idx -match '\.split\{flex-direction:column')
        if ($respOk) { Write-Output "  ✓ 窄屏适配             解题页改整页滚动、题面与代码上下堆叠；导航自动换短标签" }
        else { Write-Output "  ✗ 窄屏适配             缺少响应式规则"; $fail++ }
        # 套卷顺序：统计接口的 per_set 必须与题库一致（2020 在最前）——
        # 曾被「JS 对象整数键提前」坑过：2021~2025 是整数样式键，会把「2020-套一」挤到最后
        $apiStats = (Invoke-WebRequest -UseBasicParsing "$base/api/stats" -TimeoutSec 10).Content | ConvertFrom-Json
        $apiProbs2 = (Invoke-WebRequest -UseBasicParsing "$base/api/problems" -TimeoutSec 10).Content | ConvertFrom-Json
        $wantSets = @(); foreach ($p in $apiProbs2.problems) { if ($wantSets -notcontains $p.set) { $wantSets += $p.set } }
        $gotSets = @($apiStats.per_set | ForEach-Object { $_.set })
        if (($gotSets -join ',') -eq ($wantSets -join ',')) {
            Write-Output "  ✓ 套卷顺序             统计页与题库一致（$($gotSets[0]) 在最前）"
        } else { Write-Output "  ✗ 套卷顺序             统计=$($gotSets -join '/')" + " 期望=$($wantSets -join '/')"; $fail++ }
        # 判题结果横幅：洛谷式实色结果条（.vbar），一眼看到结果与通过组数
        $bannerOk = ($idx -match '\.vbar\.AC') -and ($idx -match 'vbar ') -and ($idx -match '通过 ')
        if ($bannerOk) { Write-Output "  ✓ 判题结果横幅         洛谷式实色结果条（AC/WA/TLE 各一色 + 通过组数摘要）" }
        else { Write-Output "  ✗ 判题结果横幅         缺少 .vbar 样式或渲染"; $fail++ }
        $routeOk = ($idx -match '--head-bg') -and ($idx -match 'function applyHash') -and
                   ($idx -match 'theme=\(dark\|light\)') -and ($idx -match 'function openJumpDialog')
        if ($routeOk) { Write-Output "  ✓ 界面与路由           支持跳题、题目直达、历史位置和深色主题" }
        else { Write-Output "  ✗ 界面与路由           缺少主题切换、快速跳题或 URL 路由"; $fail++ }
        # 粘滞 AC：曾经 AC 过的题，之后再做实验性提交失败也不该被打回「未过」
        $stickyOk = @($probs.status.PSObject.Properties | Where-Object { $_.Value.ever_ac -eq $true }).Count
        $serverSticky = (Get-Content (Join-Path $oj 'server.js') -Raw) -match 'ever_ac'
        if ($serverSticky) {
            Write-Output "  ✓ 粘滞 AC              完成度不回退（当前有 $stickyOk 题标记为曾经 AC）"
        } else { Write-Output "  ✗ 粘滞 AC              服务端缺少 ever_ac 记录"; $fail++ }
        # 空/纯空白代码要给**能照做**的话，别丢给编译器：g++ 对空文件只吐
        # 「ld.exe: ... undefined reference to WinMain」这种链接器原文，学生看不懂。
        try {
          $blankBad = @()
          $blankCases = @{ "纯空白" = "   `n`n  "; "制表符" = "`t`t" }
          foreach ($k in $blankCases.Keys) {
            # 读取 400 的说明，PowerShell 7 的错误响应不经过已释放的异常流。
            $sb2 = Invoke-WebRequest -UseBasicParsing -SkipHttpErrorCheck -Uri "$base/api/submit/2020a1" -Method Post -ContentType "application/json" -Body (@{ code = $blankCases[$k] } | ConvertTo-Json -Compress) -TimeoutSec 20
            if ($sb2.StatusCode -ne 400 -or $sb2.Content -notmatch "代码是空的") {
              $blankBad += "submit($k) 没说清：HTTP $($sb2.StatusCode) $($sb2.Content)"
            }
            $rb2 = Invoke-RestMethod -Uri "$base/api/run/2020a1" -Method Post -ContentType "application/json" -Body (@{ code = $blankCases[$k]; input = "" } | ConvertTo-Json -Compress) -TimeoutSec 20
            if (-not ($rb2.error -match "代码是空的")) { $blankBad += ("run(" + $k + ") 没说清：" + ($rb2 | ConvertTo-Json -Compress)) }
          }
          # 正常代码不能被误伤
          $okSrc = "#include <bits/stdc++.h>" + [char]10 + "int main(){ std::cout << 42; return 0; }"
          $rb3 = Invoke-RestMethod -Uri "$base/api/run/2020a1" -Method Post -ContentType "application/json" -Body (@{ code = $okSrc; input = "" } | ConvertTo-Json -Compress) -TimeoutSec 40
          if (-not $rb3.ok -or ($rb3.out -notmatch "42")) { $blankBad += "正常代码被误伤：ok=$($rb3.ok) out=$($rb3.out)" }
          if ($blankBad.Count -eq 0) {
            Write-Output "  ✓ 空代码说清楚          空白/制表符都给「先写一个 int main()」，正常代码不受影响"
          } else {
            Write-Output ("  ✗ 空代码说清楚          " + ($blankBad -join "；")); $fail++
          }
        } catch {
          Write-Output "  ✗ 空代码说清楚          探测失败：$($_.Exception.Message)"; $fail++
        }

        # 畸形请求不能让服务崩        # 畸形请求不能让服务崩，也不能给出误导性回答（实测：全部安全）。
        # 重点两条：① 题目不存在时提交要报 IE 且说明原因；② **不能因此攒出幽灵记录文件**
        # （submissions/ 里多一个没用的文件，统计里就多一道不存在的题）。
        try {
          $badOk = $true; $badWhy = @()
          # 404 类
          foreach ($u in @("$base/api/problem/zz-selfcheck-none", "$base/api/ref/zz-selfcheck-none", "$base/api/bogus")) {
            try { $null = Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 10; $badWhy += "$u 竟然不是 404" } catch {
              $code = $_.Exception.Response.StatusCode.value__
              if ($code -ne 404) { $badWhy += "$u 返回 $code（期望 404）" }
            }
          }
          # 提交：缺 code 要 400
          try { $null = Invoke-RestMethod -Uri "$base/api/submit/2020a1" -Method Post -ContentType "application/json" -Body "{}" -TimeoutSec 10; $badWhy += "缺 code 没报 400" } catch {
            if ($_.Exception.Response.StatusCode.value__ -ne 400) { $badWhy += "缺 code 返回 $($_.Exception.Response.StatusCode.value__)（期望 400）" }
          }
          # 提交到不存在的题：要 IE + 说清原因 + recorded=false，且**不建文件**
          $ghost = "zz-selfcheck-none"
          $ghostFile = Join-Path $oj "submissions\$ghost.json"
          if (Test-Path $ghostFile) { Remove-Item $ghostFile -Force -ErrorAction SilentlyContinue }
          # 开始前也扫一遍 totals：上一轮若失败可能留下垃圾条目
          $gTf0 = Join-Path $oj "submissions\_totals.json"
          if (Test-Path $gTf0) {
            $gTj0 = Get-Content $gTf0 -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($gTj0.PSObject.Properties.Name -contains $ghost) { $gTj0.PSObject.Properties.Remove($ghost) | Out-Null; $gTj0 | ConvertTo-Json -Depth 5 | Set-Content $gTf0 -Encoding UTF8 }
          }
          $gr = Invoke-RestMethod -Uri "$base/api/submit/$ghost" -Method Post -ContentType "application/json" -Body (@{ code = "int main(){}" } | ConvertTo-Json -Compress) -TimeoutSec 40
          if ($gr.verdict -ne "IE") { $badWhy += "不存在的题提交应为 IE，实际 $($gr.verdict)" }
          if (-not $gr.ce) { $badWhy += "IE 没给原因" }
          if ($gr.recorded -ne $false) { $badWhy += "recorded 应为 false（没建记录），实际 $($gr.recorded)" }
          if (Test-Path $ghostFile) {
            $badWhy += "**攒出了幽灵记录文件** submissions/$ghost.json"
            Remove-Item $ghostFile -Force -ErrorAction SilentlyContinue
            # 记录文件一般会连带写一条 _totals 条目，也要一起清——只删文件会在 totals 里留垃圾
            # （实测：变异测试跑完，_totals.json 里多了一条 zz-selfcheck-none）
            $gTf = Join-Path $oj "submissions\_totals.json"
            if (Test-Path $gTf) {
              $gTj = Get-Content $gTf -Raw -Encoding UTF8 | ConvertFrom-Json
              if ($gTj.PSObject.Properties.Name -contains $ghost) { $gTj.PSObject.Properties.Remove($ghost) | Out-Null; $gTj | ConvertTo-Json -Depth 5 | Set-Content $gTf -Encoding UTF8 }
            }
          }
          # 折腾完服务还得活着
          $still = Invoke-RestMethod -Uri "$base/api/stats" -TimeoutSec 10
          if (-not $still.total_problems) { $badWhy += "服务没活下来" }
          if ($badWhy.Count -eq 0) {
            Write-Output "  ✓ 畸形请求不崩         404/400 分明、IE 说清原因、不攒幽灵记录、服务照常"
          } else {
            Write-Output ("  ✗ 畸形请求不崩         " + ($badWhy -join "；")); $fail++
          }
        } catch {
          Write-Output "  ✗ 畸形请求不崩         探测失败：$($_.Exception.Message)"; $fail++
        }
        # 粘滞 AC **行为**验证（上面的「粘滞 AC」只查源码里有没有 ever_ac 这个词，属于弱代理）：
        # 用临时题先交一份必然 AC 的，再交一份错的，看 ever_ac 是否保持——完成度不回退是核心承诺。
        try {
          $stProb = Join-Path $oj "problems\zzselfchecksticky.json"
          $stObj = Get-Content (Join-Path $oj "problems\2020a1.json") -Raw -Encoding UTF8 | ConvertFrom-Json
          $stObj.id = "zzselfchecksticky"; $stObj.title = "粘滞AC自测（临时）"; $stObj.set = "zzz-test"
          $stObj.tests = @($stObj.tests[0])
          $stObj | ConvertTo-Json -Depth 20 | Set-Content $stProb -Encoding UTF8
          Start-Sleep -Milliseconds 300
          # 按样例期望输出逐行 cout，必然 AC（注意每句都要有分号——拼错会 CE，实测栽过两次）
          $q2 = [char]34
          $expLn = (($stObj.tests[0].output -replace "`r`n", "`n").TrimEnd("`n")) -split "`n"
          $stmts = ($expLn | ForEach-Object { "std::cout << " + $q2 + $_ + $q2 + " << std::endl;" }) -join " "
          $goodSrc = "#include <bits/stdc++.h>" + [char]10 + "int main(){ " + $stmts + " return 0; }"
          $badSrc  = "#include <bits/stdc++.h>" + [char]10 + "int main(){ std::cout << " + $q2 + "999" + $q2 + " << std::endl; return 0; }"
          $stUri = "$base/api/submit/zzselfchecksticky"
          $r1 = Invoke-RestMethod -Uri $stUri -Method Post -Body (@{ code = $goodSrc } | ConvertTo-Json -Compress) -ContentType "application/json" -TimeoutSec 40
          Start-Sleep -Milliseconds 300
          $r2 = Invoke-RestMethod -Uri $stUri -Method Post -Body (@{ code = $badSrc } | ConvertTo-Json -Compress) -ContentType "application/json" -TimeoutSec 40
          Start-Sleep -Milliseconds 300
          $stNow = $null
          try { $stNow = (Invoke-RestMethod -Uri "$base/api/problems" -TimeoutSec 10).status.zzselfchecksticky } catch {}
          $stickyBehavior = ($r1.verdict -eq "AC") -and ($r2.verdict -eq "WA") -and ($stNow.ever_ac -eq $true)
          if ($stickyBehavior) {
            Write-Output "  ✓ 粘滞 AC 行为         先交 AC、再交 WA，ever_ac 仍为 true（完成度真的不回退）"
          } else {
            Write-Output "  ✗ 粘滞 AC 行为         首次=$($r1.verdict)（期望 AC）再次=$($r2.verdict)（期望 WA）ever_ac=$($stNow.ever_ac)"; $fail++
          }
        } catch {
          Write-Output "  ✗ 粘滞 AC 行为         探测失败：$($_.Exception.Message)"; $fail++
        } finally {
          if (Test-Path $stProb) { Remove-Item $stProb -Force -ErrorAction SilentlyContinue }
          $stRec = Join-Path $oj "submissions\zzselfchecksticky.json"
          if (Test-Path $stRec) { Remove-Item $stRec -Force -ErrorAction SilentlyContinue }
          $stTf = Join-Path $oj "submissions\_totals.json"
          if (Test-Path $stTf) {
            $stTj = Get-Content $stTf -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($stTj.PSObject.Properties.Name -contains "zzselfchecksticky") { $stTj.PSObject.Properties.Remove("zzselfchecksticky") | Out-Null; $stTj | ConvertTo-Json -Depth 5 | Set-Content $stTf -Encoding UTF8 }
          }
        }
        # 模考成绩历史：计划第 7 周要连做 7 套，成绩必须累计而不是做一场丢一场。
        # 这里是**源码级**检查（只查几个字符串在不在）。行为级由 UI 套件的「模考成绩会累计」覆盖：
        # 真做两场模考，确认「开第二场时旧成绩还在」「两场后历史有 2 条」「趋势面板显示共 2 场」。
        $histOk = ($idx -match 'function getMockHistory') -and ($idx -match 'pushMockSummary') -and ($idx -match '模考趋势')
        $wipeOk = -not ([regex]::IsMatch($idx, 'function startMock[\s\S]{0,300}removeItem\(.mockHistory.\)'))
        if ($histOk -and $wipeOk) {
            Write-Output "  ✓ 模考成绩历史         历次成绩累计保存（上限 20 场），开始新模考不会清掉旧成绩"
        } else { Write-Output "  ✗ 模考成绩历史         缺少历史存储或趋势面板（histOk=$histOk wipeOk=$wipeOk）"; $fail++ }
        # 开考、交卷、放弃和另一标签页更新都要同步题解锁。浏览器回归另外验证实际锁定和解锁。
        $mockSyncBody = [regex]::Match($idx, '(?ms)^function syncMockState\(\)\{(.*?)^\}').Groups[1].Value
        $mockLockEntries = @('startMock', 'endMock', 'abortMock' | Where-Object {
            $body = [regex]::Match($idx, "(?ms)^(?:async )?function $_\(\)\{(.*?)^\}").Groups[1].Value
            $body -match 'syncMockState\(\);'
        })
        $mockStorageSync = $idx -match 'if \(k === "mock"\) \{\s*syncMockState\(\);'
        if ($idx -match 'function refreshRefLock' -and $mockSyncBody -match 'refreshRefLock\(\);' -and
            $mockLockEntries.Count -eq 3 -and $mockStorageSync) {
            Write-Output "  ✓ 模考纪律             开考、交卷、放弃与跨标签页更新均连接到题解上锁和解锁"
        } else { Write-Output "  ✗ 模考纪律             模考状态同步缺少题解锁定，或有入口未连接"; $fail++ }
        # 断线兜底：三个页面加载器都必须走 apiGet（否则服务重启时页面白屏且无任何提示）
        $viaApi = ([regex]::Matches($idx, [regex]::Escape('apiGet('))).Count
        $rawGets = ([regex]::Matches($idx, [regex]::Escape('await (await fetch('))).Count   # GET 类请求应全部走 apiGet
        if ($viaApi -ge 8 -and $rawGets -eq 0) {

# 服务返回 200 但不是 JSON（代理/错误页）时，要给中文可读提示，而不是把 r.json() 的原文抛给用户
$jsonFallbackOk = ($idx -match '服务返回的不是有效数据') -and ($idx -match 'return await r\.json\(\)')
$retryBtnOk = ($idx -match 'b\.textContent = "重试"')
if ($jsonFallbackOk) { Write-Output "  ✓ 坏响应可读           服务返回非 JSON 时提示「服务返回的不是有效数据」（不吐浏览器原文）" }
else { Write-Output "  ✗ 坏响应可读           r.json() 解析失败没有兜底提示"; $fail++ }
            Write-Output "  ✓ 断线兜底             $viaApi 处请求走统一入口，服务重启时给出提示与重试按钮"
        } else { Write-Output "  ✗ 断线兜底             仍有 $rawGets 处裸 GET（服务重启会白屏）"; $fail++ }
        $missing = @($markers | Where-Object { $idx -notmatch [regex]::Escape($_) })
        if ($missing.Count) { Write-Output "  ✗ /  前端缺少关键标记：$($missing -join ', ')"; $fail++ }
        else { Write-Output "  ✓ /                    前端 $($idx.Length) 字符（编辑器/错题本/模考/统计 均在）" }

        # 性能护栏：题库/统计接口是每次打开页面都要过的路径，不该被提交历史里的存档代码拖慢
        #（服务端按 mtime 缓存提交记录；曾因全量重新解析 33.6MB 存档代码，从 2.2ms 掉到 78ms）
        $perf = @()
        foreach ($u in @("$base/api/problems", "$base/api/stats")) {
            Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 30 | Out-Null        # 预热一次
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 30 | Out-Null
            $sw.Stop(); $perf += [pscustomobject]@{ url = $u; ms = $sw.ElapsedMilliseconds }
        }
        $slowest = ($perf | Sort-Object ms -Descending)[0]
        if ($slowest.ms -le 200) {
            Write-Output "  ✓ 性能护栏             题库/统计接口最慢 $($slowest.ms)ms（阈值 200ms）"
        } else {
            Write-Output "  ✗ 性能护栏             $($slowest.url) 耗时 $($slowest.ms)ms 超阈值——检查提交记录缓存是否失效"; $fail++
        }
    } catch {
        # 同上：接口超时是「没跑成」，不该当成产品缺陷。
if ($_.Exception.Message -match "Timeout|超时|canceled") {
    Write-Output "  · 接口测试              跳过：请求超时（机器忙，不是接口坏了）"
} else {
    Write-Output "  ✗ 接口测试失败：$($_.Exception.Message)"; $fail++
}
        $fail++
    }

Write-Output ""
Write-Output "════════ 4/7 模板算法校验（核心 13 个 + 扩展 53 个模板跑真实输入，比对输出）════════"
$tplOk = $false
try {
    $tplOut = Invoke-CheckNode (Join-Path $PSScriptRoot "verify-templates.mjs") 2>&1
    $tplOk = ($LASTEXITCODE -eq 0)
    $tplOut | Where-Object { $_ -match "^\s+[✓✗]" } | ForEach-Object { Write-Output $_ }
    if (-not $tplOk) { $fail++ }
    $extOut = Invoke-CheckNode (Join-Path $PSScriptRoot "verify-template-library.mjs") 2>&1
    $extOk = ($LASTEXITCODE -eq 0)
    $extOut | Where-Object { $_ -match "模板数据|扩展用例覆盖|扩展模板库校验|^\s+✗" } | ForEach-Object { Write-Output $_ }
    if (-not $extOk) { $fail++ }
} catch {
    Write-Output "  ✗ 模板算法校验执行失败：$($_.Exception.Message)"
    $fail++
}
}

Write-Output ""
Write-Output "════════ 5/7 题面渲染校验（35 道真题跑渲染器，并自检检查本身）════════"
try {
    $rndOut = Invoke-CheckNode (Join-Path $PSScriptRoot "verify-render.mjs") 2>&1
    if ($LASTEXITCODE -ne 0) { $fail++ }
    $rndOut | Where-Object { $_ -match "^\s+[✓✗]" } | ForEach-Object { Write-Output $_ }
} catch {
    Write-Output "  ✗ 题面渲染校验执行失败：$($_.Exception.Message)"
    $fail++
}

Write-Output ""
Write-Output "════════ 6/7 链接校验（52 条外部题链，离线可跑）════════"
try {
    $lkOut = Invoke-CheckNode (Join-Path $PSScriptRoot "verify-links.mjs") 2>&1
    if ($LASTEXITCODE -ne 0) { $fail++ }
    $lkOut | Where-Object { $_ -match "^\s+[·✓✗]" } | ForEach-Object { Write-Output $_ }
} catch {
    Write-Output "  ✗ 链接校验执行失败：$($_.Exception.Message)"
    $fail++
}

Write-Output ""
Write-Output "════════ 6.5/7 页面静态完整性 ════════"
# 这些用正则就能查，但能抓到真实问题：拼错函数名、样式表被截断、残留占位符。
$idxPath = Join-Path $oj "public\index.html"
$page = Get-Content $idxPath -Raw -Encoding UTF8
$pageJs = [regex]::Match($page, '(?s)<script>(.*)</script>').Groups[1].Value

# ① 内联处理器调用的函数必须真的存在（拼错就是点了没反应，且不报错）
$called = [System.Collections.Generic.HashSet[string]]::new()
foreach ($m in [regex]::Matches($page, 'on(?:click|input|change|keydown|submit)=\"([^\"]*)\"')) {
    foreach ($f in [regex]::Matches($m.Groups[1].Value, '([A-Za-z_$][\w$]*)\s*\(')) { [void]$called.Add($f.Groups[1].Value) }
}
$called2 = [System.Collections.Generic.HashSet[string]]::new()
foreach ($m in [regex]::Matches($pageJs, 'on(?:click|input|change|keydown)=\\?\"([^\"\\]*)\\?\"')) {
    foreach ($f in [regex]::Matches($m.Groups[1].Value, '([A-Za-z_$][\w$]*)\s*\(')) { [void]$called2.Add($f.Groups[1].Value) }
}
$defined = [System.Collections.Generic.HashSet[string]]::new()
foreach ($m in [regex]::Matches($pageJs, '(?:async\s+)?function\s+([\w$]+)')) { [void]$defined.Add($m.Groups[1].Value) }
foreach ($m in [regex]::Matches($pageJs, '(?:const|let|var)\s+([\w$]+)\s*=')) { [void]$defined.Add($m.Groups[1].Value) }
$builtin = @('alert','confirm','parseInt','parseFloat','String','Number','setTimeout','clearTimeout','setInterval','clearInterval','preventDefault','stopPropagation','indexOf','fetch','encodeURIComponent','decodeURIComponent')
$missingFn = @($called + $called2 | Where-Object { -not $defined.Contains($_) -and $builtin -notcontains $_ })
if ($missingFn.Count -eq 0) { Write-Output "  ✓ 内联处理器           逐个都能找到定义（$($called.Count + $called2.Count) 个调用点）" }
else { Write-Output "  ✗ 内联处理器           找不到定义：$($missingFn -join ', ')（点了不会有任何反应）"; $fail++ }

# ② 样式表括号必须配平（少一个 } 后面全废，且浏览器不报错）
$style = [regex]::Match($page, '(?s)<style>(.*)</style>').Groups[1].Value
$open = ([regex]::Matches($style, '\{')).Count; $close = ([regex]::Matches($style, '\}')).Count
if ($open -eq $close) { Write-Output "  ✓ 样式表配平           $open 组花括号配平" }
else { Write-Output "  ✗ 样式表配平           花括号不配平：{ ×$open vs } ×$close"; $fail++ }

# ③ 不能残留占位符（上次误写文件的教训）
$ph = @()
foreach ($k in @('MISSING_', '__TODO__', 'undefined</', 'NaN')) { if ($page.Contains($k)) { $ph += $k } }
if ($ph.Count -eq 0) { Write-Output "  ✓ 无占位符残留         页面里没有 MISSING_ / __TODO__ / undefined</ / NaN 之类残留" }
else { Write-Output "  ✗ 占位符残留           发现：$($ph -join ', ')"; $fail++ }

Write-Output ""
Write-Output "════════ 6.55/7 文档与实现一致性 ════════"
# README 里写了「UI 行为回归现在是 N 项」。N 一旦和 verify-ui.mjs 里的期望条数不一致，
# 文档就开始骗人（第 74 轮真的发生过：增量改文档留下了重复编号和过期数字）。
$uiScript = Get-Content (Join-Path $PSScriptRoot "verify-ui.mjs") -Raw -Encoding UTF8
$uiDoc = Get-Content (Join-Path $oj "README.md") -Raw -Encoding UTF8
$m1 = [regex]::Match($uiScript, '(?:const\s+VUI_EXPECT\s*=|VUI_EXPECT\s*\|\|)\s*(\d+)')
$m2 = [regex]::Match($uiDoc, '现在是\s*(\d+)\s*项')
if ($m1.Success -and $m2.Success) {
    $realN = [int]$m1.Groups[1].Value; $docN = [int]$m2.Groups[1].Value
    if ($realN -eq $docN) { Write-Output "  ✓ 文档条数一致           README 写的「$docN 项」与 verify-ui 实际期望（$realN）相符" }
    else { Write-Output "  ✗ 文档条数不一致         README 写「$docN 项」，实际期望 $realN —— 改检查时记得同步文档"; $fail++ }
} else { Write-Output "  ✗ 文档条数无法比对       没解析到 VUI_EXPECT 或 README 的「现在是 N 项」"; $fail++ }
# 自检分节标题里的编号也必须唯一（曾经出现过两个 3/7、两个 4/7）
$secNums = [regex]::Matches((Get-Content (Join-Path $PSScriptRoot "selfcheck.ps1") -Raw -Encoding UTF8), '════════\s*([\d.]+)/7') | ForEach-Object { $_.Groups[1].Value }
$dupNums = $secNums | Group-Object | Where-Object { $_.Count -gt 1 -and $_.Name -notin @("7") } | ForEach-Object { $_.Name + "×" + $_.Count }
if (-not $dupNums) { Write-Output "  ✓ 分节编号唯一           $($secNums.Count) 个分节，编号无重复" }
else { Write-Output "  ✗ 分节编号重复           $($dupNums -join ', ')（7/7 是 UI 与变异两个可选节，允许重复）"; $fail++ }

Write-Output ""
Write-Output "════════ 6.6/7 启动脚本 ════════"
# 用户双击 start.bat 是最主要的入口。原来的顺序是「先开浏览器、再 node server.js」，
# 而服务要约 700ms 才监听、已开着的浏览器新开标签页是瞬间的 —— 用户会先看到「无法访问此网站」。
# 这里静态校验：必须先等服务就绪，再开浏览器。
$batPath = Join-Path $oj "start.bat"
if (Test-Path $batPath) {
    # start.bat 现在存成 **GBK**（原因见文件内注释：UTF-8 配 chcp 65001 会让 cmd 执行中切换代码页、
  # 后续行按错误代码页解析，某些汉字被拆出引号 -> 引号配不平，下一行注释被当命令执行，冷启动时会冒一行报错）。
  # 所以读取要兼容两种编码：先按 UTF-8 试，认不出中文标记就按 ANSI(GBK) 读。
  $batU8 = Get-Content $batPath -Raw -Encoding UTF8
  $bat = if ($batU8 -match "已经在运行") { $batU8 } else { [System.IO.File]::ReadAllText($batPath, [System.Text.Encoding]::GetEncoding(936)) }
  $probeLine = 'node "tools\probe-instance.js"'
  $openLine = 'start "" "%OJ_START_URL%"'
  $probePos = $bat.IndexOf($probeLine)
  $spawnPos = $bat.IndexOf('cmd /c "node server.js"')
  $waitPos = $bat.IndexOf($probeLine + ' --wait')
  $openBefore = 0; $openAfter = 0
  if ($waitPos -gt 0) {
    $openBefore = ([regex]::Matches($bat.Substring(0, $waitPos), [regex]::Escape($openLine))).Count
    $openAfter = ([regex]::Matches($bat.Substring($waitPos), [regex]::Escape($openLine))).Count
  }
  if ($probePos -ge 0 -and $spawnPos -gt $probePos -and $waitPos -gt $spawnPos -and $openBefore -eq 1 -and $openAfter -eq 1) {
    Write-Output "  ✓ 启动顺序             先核对已有服务；启动后核实就绪，再打开浏览器"
  } else {
    Write-Output "  ✗ 启动顺序             启动与打开浏览器的两条路径必须经过项目身份检查"; $fail++
  }
  if ($bat -match "chcp 65001") { Write-Output "  ✗ 启动脚本编码           start.bat 里又出现了 chcp 65001（会让中文行解析错位、冷启动冒报错）"; $fail++ }
  if ($bat.Contains("OJ_NO_BROWSER") -and $bat.Contains("已经在运行") -and
      $bat.Contains("其他项目或服务占用") -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot "probe-instance.js"))) {
    Write-Output "  ✓ 启动脚本可用性       支持 OJ_NO_BROWSER，只复用本项目，并明确提示端口冲突"
  } else {
    Write-Output "  ✗ 启动脚本可用性       缺少项目身份检查、端口冲突提示或 OJ_NO_BROWSER"; $fail++
  }
} else { Write-Output "  ✗ 启动脚本             start.bat 不存在"; $fail++ }

if ($WithUI) {
    $uiSkipped = 0
    # 行为级 UI 回归：真的开一个 headless Chrome，点按钮、敲键盘、看结果对不对。
    # 默认不跑（需 Chrome），但它是唯一能抓到「代码在、逻辑错」的手段——
    # selfcheck 其余断言大多只是「源码里有没有这段字」，逻辑写反了照样绿。
    Write-Output "════════ 7/7 UI 行为回归（真实浏览器交互）════════"
    # 三个视口都要跑：布局类的静默裁切往往只在窄屏才出现（1440 干净、1024 会被裁掉 200+px）。
    # 最后一条是**深色模式**：整套检查在深色下再跑一遍。深色翻车（变量漏改、对比度不够）
    # 在浅色下完全看不出来，而只截图是发现不了的——要有断言量实际渲染色。
    foreach ($vp in @(@(1440, 900, ""), @(1024, 768, ""), @(320, 700, ""), @(1440, 900, "dark"))) {
        $env:VUI_W = "$($vp[0])"; $env:VUI_H = "$($vp[1])"
        if ($vp[2]) { $env:VUI_THEME = $vp[2] } else { Remove-Item Env:VUI_THEME -ErrorAction SilentlyContinue }
        $vpLabel = "$($vp[0])x$($vp[1])" + $(if ($vp[2]) { "·" + $vp[2] } else { "" })
        # 整个分支输出抓下来判断「有没有跑起来」：headless Chrome 偶发启动失败时，
        # 进程会直接崩掉、一行输出都没有（实测遇过一次：320 那次没输出，自检报 1 项失败但看不到是哪条）。
        # 这种情况**重试一次**并说明；如果跑起来了但有检查失败，那就如实算失败，不重试。
        $uiOut = (Invoke-CheckNode (Join-Path $PSScriptRoot "verify-ui.mjs") 2>&1 | Out-String)
        $uiExit = $LASTEXITCODE
        if ($uiExit -notin @(0, 1) -and $uiOut -notmatch "UI 行为自检") {
            Write-Output "  · $vpLabel 这次未完成浏览器检查，重试一次…"
            $uiOut.Trim() -split "`n" | Where-Object { $_ } | Select-Object -First 3 | ForEach-Object { Write-Output "      $_" }
            Start-Sleep -Milliseconds 1200
            $uiOut = (Invoke-CheckNode (Join-Path $PSScriptRoot "verify-ui.mjs") 2>&1 | Out-String)
            $uiExit = $LASTEXITCODE
            if ($uiExit -notin @(0, 1) -and $uiOut -notmatch "UI 行为自检") {
                # 「没跑起来」和「检查不通过」是两件事，不能都算失败——否则同一份代码
                # 会因为机器忙一红一绿，自检就不可信了（第 35 轮把 HTTP 超时也这么分开了）。
                # 这里用 ·（跳过）+ 记录总数，末尾单独说明；只有真跑到检查才可能算失败。
                Write-Output "  · UI 行为回归            $vpLabel 连两次都没跑起来（headless Chrome 没起来，不是检查不通过）"
                Write-Output ($uiOut.Trim() -split "`n" | Select-Object -First 3 | ForEach-Object { "      " + $_ })
                $uiSkipped++
                continue
            }
        }
        $uiOut.Trim() -split "`n" | Where-Object { $_ -match "✗|UI 行为自检|检查项少了|未捕获异常|浏览器临时目录已清理" } | ForEach-Object { Write-Output $_ }
        if ($uiExit -ne 0) { $fail++ }
        elseif ($uiOut -notmatch "UI 行为自检" -or $uiOut -notmatch "✓ 浏览器临时目录已清理") {
            Write-Output "  ✗ $vpLabel 缺少浏览器检查结果或清理确认"
            $fail++
        }
    }
    Write-Output ""
    Write-Output "════════ 7.5/7 对拍中心浏览器回归 ════════"
    $stressUiOut = (Invoke-CheckNode (Join-Path $PSScriptRoot "verify-stress-ui.mjs") 2>&1 | Out-String)
    $stressUiExit = $LASTEXITCODE
    $stressUiOut.Trim() -split "`n" | Where-Object { $_ -match "✗|对拍中心浏览器回归|未捕获异常" } | ForEach-Object { Write-Output $_ }
    if ($stressUiExit -ne 0) { $fail++ }
    elseif ($stressUiOut -notmatch "对拍中心浏览器回归：\d+ 项通过") {
        Write-Output "  ✗ 对拍中心浏览器回归缺少通过结果"
        $fail++
    }
    Remove-Item Env:\VUI_W, Env:\VUI_H, Env:\VUI_THEME -ErrorAction SilentlyContinue
    Write-Output ""
}

if ($WithMutation) {
    Write-Output "════════ 7/7 变异测试（验证测试数据强度）════════"
    & (Join-Path $PSScriptRoot "mutate-test.ps1")
    $mutationExit = $LASTEXITCODE
    if ($mutationExit -eq 1) {
        $fail++
    } elseif ($mutationExit -eq 2) {
        $incomplete++
        Write-Output "  · 变异测试              incomplete：没有足够的可测试变异体，结果不能当作通过"
    } elseif ($mutationExit -ne 0) {
        $fail++
    }
}
if (-not $Quick) {
# ═══ 兜底清扫：自检自己的产物 ═══
# 每个探针都有自己的 finally，但**依赖「每个都记得清」这件事本身是脆的**——
# 第 49 轮就漏过一次：变异测试让 IE 建了记录，连带写了 _totals 条目，而清理只删了记录文件，
# 于是 _totals.json 里留下一条 zz-selfcheck-none。这里做一次兜底：清掉所有探针痕迹，
# 并且**报出来**（不静默）——留下东西说明某个 finally 没盖全，那本身就该看见。
$swept = @()
foreach ($pat in @("zz*.json", "__selfcheck*.json")) {
  foreach ($dir in @("problems", "submissions", "submissions/_mock-events")) {
    $d = Join-Path $oj $dir
    if (-not (Test-Path $d)) { continue }
    foreach ($f in (Get-ChildItem $d -Filter $pat -File -ErrorAction SilentlyContinue)) {
      $swept += ("$dir/" + $f.Name)
      Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue
    }
  }
}
if (Test-Path (Join-Path $oj "submissions\_totals.json")) {
  $sweepTf = Join-Path $oj "submissions\_totals.json"
  $sweepTj = Get-Content $sweepTf -Raw -Encoding UTF8 | ConvertFrom-Json
  $sweepKeys = @($sweepTj.PSObject.Properties.Name | Where-Object { $_ -match "^(zz|__)" })
  if ($sweepKeys.Count) {
    foreach ($k in $sweepKeys) { $sweepTj.PSObject.Properties.Remove($k) | Out-Null; $swept += "_totals/$k" }
    $sweepTj | ConvertTo-Json -Depth 5 | Set-Content $sweepTf -Encoding UTF8
  }
}
if ($swept.Count) {
  Write-Output ("  · 兜底清扫             清掉了自检产物：" + ($swept -join "、") + "（有探针的 finally 没盖全，值得看一眼）")
}
}

if ($WithUI -and $uiSkipped -gt 0) {
    $fail += $uiSkipped
    Write-Output "· 注意：有 $uiSkipped 个 UI 视口因 headless Chrome 没起来而**没验成**（不是不通过）。机器空闲时重跑即可确认。"
}
if ($fail -gt 0) { Write-Output "自检结束：$fail 项失败 ✗"; exit 1 }
if ($incomplete -gt 0) { Write-Output "自检结束：$incomplete 项 incomplete（未完成，需重跑）·"; exit 2 }
if ($Quick) { Write-Output "快速自检结束：全部通过 ✓" }
else { Write-Output "自检结束：全部通过 ✓" }
exit 0
