# verify-full.ps1 — 全量复跑：用参考程序重跑每个测试，与题目 JSON 里的 expected 逐字比对
# 退出码：0 = 全部正常退出且输出一致；1 = 缺 exe、运行失败、超时或输出不一致
$ErrorActionPreference = "Continue"
$oj = Split-Path $PSScriptRoot -Parent
Set-Location $oj
$problems = Get-ChildItem (Join-Path $oj "problems") -Filter *.json | Sort-Object Name

# 参考源码比 ref-bin 里的 exe 新，说明 exe 可能过期，先提示（test 数据就是这些 exe 生成的）
$stale = @()
foreach ($f in Get-ChildItem (Join-Path $oj "ref") -Filter *.cpp -ErrorAction SilentlyContinue) {
    $exe = Join-Path $oj "ref-bin\$($f.BaseName).exe"
    if (-not (Test-Path $exe)) { $stale += "$($f.BaseName)(缺 exe)" }
    elseif ((Get-Item $exe).LastWriteTime -lt $f.LastWriteTime) { $stale += "$($f.BaseName)(exe 早于源码)" }
}
if ($stale) { Write-Output "  ⚠ ref-bin 可能过期，建议先重编：$($stale -join ', ')" }

# 顺手清掉**上次遗留**的临时文件（脚本被强杀时不会执行到清理）。只删 1 小时前的：
# 万一别的终端正在同时跑这个脚本，别把它正在用的文件删掉。
$cut = (Get-Date).AddHours(-1)
Get-ChildItem $env:TEMP -Filter "vf-*" -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $cut } | ForEach-Object {
  Remove-Item $_.FullName -Force -ErrorAction SilentlyContinue
}

$totalTests = 0; $mismatch = @(); $slow = @()
$sw = [System.Diagnostics.Stopwatch]::StartNew()
foreach ($pf in $problems) {
    $id = $pf.BaseName
    $p = Get-Content $pf.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    $exe = Join-Path $oj "ref-bin\$id.exe"
    if (-not (Test-Path $exe)) { $mismatch += "$id : 缺 exe"; continue }
    # 临时文件名必须**每次唯一**：固定名字一旦被残留进程锁住，之后每次都会写不进去，
    # 而症状会伪装成「输出不一致」（实测：一个卡住的 2022-4.exe 让同一题 14 个测试全报假失败）。
    $tag = "$id-$PID-$([guid]::NewGuid().ToString("N").Substring(0,8))"
    $in  = Join-Path $env:TEMP "vf-$tag.in"
    $out = Join-Path $env:TEMP "vf-$tag.out"
    for ($i = 0; $i -lt $p.tests.Count; $i++) {
        $t = $p.tests[$i]
        try {
          [System.IO.File]::WriteAllText($in, $t.input, [System.Text.UTF8Encoding]::new($false))
        } catch { $mismatch += "$id test-$($i+1) : 临时文件写不进去（$($_.Exception.Message.Split([char]10)[0])）"; continue }
        $t0 = [System.Diagnostics.Stopwatch]::StartNew()
        try {
            $proc = Start-Process -PassThru -NoNewWindow -FilePath $exe -RedirectStandardInput $in -RedirectStandardOutput $out -ErrorAction Stop
        } catch { $mismatch += "$id test-$($i+1) : 参考程序启动失败（$($_.Exception.Message)）"; continue }
        if (-not $proc.WaitForExit(15000)) { $proc.Kill(); $mismatch += "$id test-$($i+1) : 超时"; continue }
        $t0.Stop()
        if ($proc.ExitCode -ne 0) {
            $mismatch += "$id test-$($i+1) : 参考程序异常退出（退出码 $($proc.ExitCode)）"
            continue
        }
        try { $got = [System.IO.File]::ReadAllText($out) }
        catch { $mismatch += "$id test-$($i+1) : 临时文件读不出来（$($_.Exception.Message.Split([char]10)[0])）"; continue }
        # 比较必须**与判题器 server.js 的 normOut 完全一致**：\r\n→\n、剥每行行尾空白、去文末空行。
        # 原来只做了 `\r\n`→`\n`，于是 expected 一旦带行尾空白，判题会判 AC 而这里会报「输出不一致」——
        # 同一份数据两个工具给出相反结论，这种假警报最误导人（实测确认过）。
        $got = $got -replace "`r`n", "`n"
        $exp = ([string]$t.output) -replace "`r`n", "`n"
        $got = (($got -split "`n" | ForEach-Object { $_ -replace "[ `t]+$", "" }) -join "`n").TrimEnd("`n")
        $exp = (($exp -split "`n" | ForEach-Object { $_ -replace "[ `t]+$", "" }) -join "`n").TrimEnd("`n")
        $totalTests++
        if ($got -cne $exp) { $mismatch += "$id test-$($i+1) : 输出不一致" }
        if ($t0.ElapsedMilliseconds -gt 3000) { $slow += "$id test-$($i+1) : $($t0.ElapsedMilliseconds)ms" }
    }
    Remove-Item $in, $out -Force -ErrorAction SilentlyContinue
}
$sw.Stop()
Write-Output "════════════════════════════════════════"
Write-Output "全量复跑：$($problems.Count) 题 / $totalTests 测试，用时 $([math]::Round($sw.Elapsed.TotalSeconds,1))s"
if ($mismatch.Count) {
    Write-Output "不一致 $($mismatch.Count) 项："
    $mismatch | Select-Object -First 30 | ForEach-Object { Write-Output "  ✗ $_" }
    exit 1
}
if ($slow.Count) { Write-Output "偏慢测试（>3s，考场卡时风险）："; $slow | ForEach-Object { Write-Output "  ⚠ $_" } }
Write-Output "✓ 全部测试与 expected 完全一致"
exit 0
