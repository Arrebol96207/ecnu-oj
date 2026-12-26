# mutate-test.ps1 — 变异测试：验证题库能否检出参考程序中的典型错误
param(
    [ValidateRange(1, 16)]
    [int]$Jobs = [Math]::Min(4, [Math]::Max(1, [Math]::Floor([Environment]::ProcessorCount / 2)))
)
$ErrorActionPreference = "Stop"
$oj = Split-Path $PSScriptRoot -Parent
if ($PSVersionTable.PSVersion.Major -lt 7) { $Jobs = 1 }

function Test-ProblemMutations(
    $id, $oj, $work, [string[]]$pchArgs, [switch]$DeferTimeouts, [object[]]$PreviousMutations
) {
    $problemWork = Join-Path $work $id
    $source = Join-Path $oj "ref\$id.cpp"

    function Read-NormalizedOutput($file) {
        $text = [IO.File]::ReadAllText($file).Replace(([string][char]13 + [char]10), [string][char]10)
        return [regex]::Replace($text, '(?m)[ \t]+$', '').TrimEnd([char]10)
    }

    # 同一题的所有变异共用一份期望输出。
    $cases = @(Get-ChildItem -LiteralPath (Join-Path $oj "tests\$id") -Filter '*.in' -File |
        Sort-Object { [int]$_.BaseName } |
        ForEach-Object {
            [pscustomobject]@{
                Name = "test-$($_.BaseName)"
                InputPath = $_.FullName
                Expected = Read-NormalizedOutput ([IO.Path]::ChangeExtension($_.FullName, '.out'))
            }
        })
    if (-not $cases.Count) { throw "没有可用的测试数据" }

    function Build-Executable($inputSource, $executable, [string[]]$options) {
        $compilerArgs = @("-O2", "-std=c++17", "-w") + $options +
            @("-o", ('"' + $executable + '"'), ('"' + $inputSource + '"'))
        for ($attempt = 1; $attempt -le 2; $attempt++) {
            Remove-Item -LiteralPath $executable -Force -ErrorAction SilentlyContinue
            $compiler = Start-Process -PassThru -NoNewWindow -Wait -WorkingDirectory $oj -FilePath "g++" -ArgumentList $compilerArgs -RedirectStandardError (Join-Path $problemWork "cc.err")
            try {
                if ($compiler.ExitCode -eq 0 -and (Test-Path -LiteralPath $executable -PathType Leaf)) { return $true }
            } finally {
                $compiler.Dispose()
            }
        }
        if (Test-Path -LiteralPath $executable -PathType Leaf) {
            Remove-Item -LiteralPath $executable -Force
        }
        return $false
    }

    function Invoke-Case($executable, $case, $timeoutMs) {
        $output = [IO.Path]::ChangeExtension($executable, '.stdout')
        $stderr = [IO.Path]::ChangeExtension($executable, '.stderr')
        $proc = Start-Process -PassThru -NoNewWindow -WorkingDirectory $oj -FilePath $executable -RedirectStandardInput $case.InputPath -RedirectStandardOutput $output -RedirectStandardError $stderr
        try {
            $timedOut = -not $proc.WaitForExit($timeoutMs)
            if ($timedOut) {
                try { $proc.Kill() } catch [InvalidOperationException] { if (-not $proc.HasExited) { throw } }
                if (-not $proc.WaitForExit(5000)) { throw "$($case.Name) 超时后无法停止测试程序" }
            }
            $proc.WaitForExit()
            return [pscustomobject]@{
                TimedOut = $timedOut
                ExitCode = $proc.ExitCode
                Output = $output
                Stderr = $stderr
            }
        } finally {
            $proc.Dispose()
        }
    }

    function Find-ContractFailure($mutation) {
        $checkedMutant = [IO.Path]::ChangeExtension($mutation.Source, '.checked.exe')
        $checkedRef = Join-Path $problemWork "$id-checked-ref.exe"
        $debugFlags = @('-D_GLIBCXX_DEBUG')
        if (-not (Test-Path -LiteralPath $checkedMutant -PathType Leaf)) {
            if (-not (Build-Executable $mutation.Source $checkedMutant $debugFlags)) {
                throw "检查构建未能编译变异体"
            }
        }
        for (; $mutation.CaseIndex -lt $cases.Count; $mutation.CaseIndex++) {
            $case = $cases[$mutation.CaseIndex]
            $candidate = Invoke-Case $checkedMutant $case 15000
            if ($candidate.TimedOut) { throw [TimeoutException]::new("$($case.Name) 检查构建运行超时") }
            if ($candidate.ExitCode -eq 0) { continue }
            $diagnostic = Select-String -LiteralPath $candidate.Stderr -Pattern '^Error: ' |
                Select-Object -First 1 -ExpandProperty Line
            if (-not $diagnostic) { throw "$($case.Name) 检查构建退出码 $($candidate.ExitCode)，没有容器或排序诊断" }

            # 同一输入也必须让检查版参考程序正常结束并输出正确答案。
            if (-not (Test-Path -LiteralPath $checkedRef -PathType Leaf)) {
                if (-not (Build-Executable $source $checkedRef $debugFlags)) { throw "检查构建未能编译参考程序" }
            }
            $control = Invoke-Case $checkedRef $case 15000
            if ($control.TimedOut) { throw [TimeoutException]::new("$($case.Name) 检查版参考程序运行超时") }
            if ($control.ExitCode -ne 0 -or -not [string]::Equals((Read-NormalizedOutput $control.Output), $case.Expected, [StringComparison]::Ordinal)) {
                throw "$($case.Name) 的检查版参考程序未通过"
            }
            return "$($case.Name) $diagnostic"
        }
        return $null
    }

    function Test-Mutation($mutation) {
        if (-not $mutation.CheckedBuild) {
            $exe = [IO.Path]::ChangeExtension($mutation.Source, '.exe')
            for (; $mutation.CaseIndex -lt $cases.Count; $mutation.CaseIndex++) {
                $case = $cases[$mutation.CaseIndex]
                $result = Invoke-Case $exe $case 4000
                if ($result.TimedOut -and $DeferTimeouts) {
                    $mutation.Detail = "$($case.Name) 发布构建运行超时"
                    return
                }
                if ($result.TimedOut -or $result.ExitCode -ne 0 -or -not [string]::Equals((Read-NormalizedOutput $result.Output), $case.Expected, [StringComparison]::Ordinal)) {
                    $mutation.Status = 'killed'
                    return
                }
            }
            $mutation.CheckedBuild = $true
            $mutation.CaseIndex = 0
        }

        try {
            $mutation.Detail = Find-ContractFailure $mutation
            $mutation.Status = if ($mutation.Detail) { 'checked' } else { 'survived' }
        } catch {
            $mutation.Detail = $_.Exception.Message
            if ($DeferTimeouts -and $_.Exception -is [TimeoutException]) { return }
            $mutation.Status = 'error'
        }
    }

    if ($null -ne $PreviousMutations) {
        $mutations = $PreviousMutations
        foreach ($mutation in $mutations) {
            if ($mutation.Status -eq 'pending') { Test-Mutation $mutation }
        }
    } else {
        New-Item -ItemType Directory -Path $problemWork | Out-Null
        $code = [IO.File]::ReadAllText($source)
        $lines = $code -split [string][char]10
        # 只替换非注释行中第一处匹配。
        $rules = @(
            @{ n = "off-by-one(+1→+2)"; p = '\+ 1';       r = '+ 2' },
            @{ n = "off-by-one(-1→-2)"; p = '- 1';        r = '- 2' },
            @{ n = "boundary(<→<=)"; p = '< ';           r = '<= ' },
            @{ n = "boundary(<=→<)"; p = '<=';           r = '< ' },
            @{ n = "boundary(>→>=)"; p = '> ';           r = '>= ' },
            @{ n = "overflow(64→32bit)"; p = 'long long'; r = 'int' },
            @{ n = "logic(max→min)"; p = '\bmax\(';      r = 'min(' },
            @{ n = "logic(min→max)"; p = '\bmin\(';      r = 'max(' }
        )
        $variant = 0
        $mutations = @(foreach ($rule in $rules) {
            $match = $null
            foreach ($candidate in [regex]::Matches($code, $rule.p)) {
                $lineStart = $code.LastIndexOf([char]10, [Math]::Max(0, $candidate.Index - 1)) + 1
                if ($code.Substring($lineStart, $candidate.Index - $lineStart).Contains('//')) { continue }
                $match = $candidate
                break
            }
            if (-not $match) { continue }

            $variant++
            $hitLine = ($code.Substring(0, $match.Index) -split [string][char]10).Count
            $mutantSource = Join-Path $problemWork "$id-mut-$variant.cpp"
            $mutantCode = $code.Remove($match.Index, $match.Length).Insert($match.Index, $rule.r)
            $mutation = [pscustomobject]@{
                Rule = $rule.n
                Line = $hitLine
                Context = $lines[$hitLine - 1].Trim()
                Source = $mutantSource
                CheckedBuild = $false
                CaseIndex = 0
                Status = 'pending'
                Detail = ''
            }
            [IO.File]::WriteAllText($mutantSource, $mutantCode, [Text.UTF8Encoding]::new($false))
            if (Build-Executable $mutantSource ([IO.Path]::ChangeExtension($mutantSource, '.exe')) $pchArgs) {
                Test-Mutation $mutation
            } else {
                $mutation.Status = 'invalid'
            }
            $mutation
        })
    }

    return [pscustomobject]@{ Id = $id; Mutations = $mutations }
}

$tempRoot = [IO.Path]::TrimEndingDirectorySeparator((Resolve-Path -LiteralPath ([IO.Path]::GetTempPath())).ProviderPath)
$workName = 'oj-mutants-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$work = (New-Item -ItemType Directory -Path (Join-Path $tempRoot $workName)).FullName
$failed = $false
$incomplete = $false
try {
    $pch = Join-Path $tempRoot 'ecnu-oj-judge\pch.hpp'
    $pchArgs = @()
    if ((Test-Path -LiteralPath $pch -PathType Leaf) -and (Test-Path -LiteralPath "$pch.gch" -PathType Leaf)) {
        $pchArgs = @('-include', ('"' + $pch + '"'))
    }
    $ids = @(Get-ChildItem -LiteralPath (Join-Path $oj 'problems') -Filter '*.json' -File |
        Sort-Object Name | ForEach-Object {
            if (Test-Path -LiteralPath (Join-Path $oj "ref\$($_.BaseName).cpp") -PathType Leaf) { $_.BaseName }
        })
    Write-Output "变异测试：$($ids.Count) 道题，同时运行最多 $Jobs 道"
    if ($Jobs -eq 1) {
        $results = @(foreach ($id in $ids) { Test-ProblemMutations $id $oj $work $pchArgs })
    } else {
        # 各工作进程独立启动编译和测试，避免 Windows 并发重定向时继承其他任务的文件句柄。
        $worker = (Get-Item Function:\Test-ProblemMutations).Definition
        $workers = @()
        try {
            for ($slot = 0; $slot -lt [Math]::Min($Jobs, $ids.Count); $slot++) {
                $batch = @(for ($i = $slot; $i -lt $ids.Count; $i += $Jobs) { $ids[$i] })
                $workers += Start-Job -ArgumentList $worker, $batch, $oj, $work, $pchArgs -ScriptBlock {
                    param($definition, $problems, $project, $temp, $includeFlags)
                    $ErrorActionPreference = 'Stop'
                    $runProblem = [scriptblock]::Create($definition)
                    foreach ($problem in $problems) { & $runProblem $problem $project $temp $includeFlags -DeferTimeouts }
                }
            }
            $workers | Wait-Job | Out-Null
            $results = @($workers | Receive-Job)
        } finally {
            $workers | Remove-Job -Force
        }
    }
    if ($results.Count -ne $ids.Count) { throw "有题目未返回变异结果" }

    $killedTotal = 0
    $invalidTotal = 0
    $checkedTotal = 0
    $mutantTotal = 0
    $survivors = @()
    $errors = @()
    foreach ($result in ($results | Sort-Object Id)) {
        $id = $result.Id
        $pending = @($result.Mutations | Where-Object Status -eq 'pending')
        if ($pending.Count) {
            foreach ($mutation in $pending) {
                Write-Output "  · $id ← $($mutation.Rule)，$($mutation.Detail)，按原时限串行复核"
            }
            # 复用同一次构建，从超时用例继续。已经完成的变异保留原结果。
            $result = Test-ProblemMutations $id $oj $work $pchArgs -PreviousMutations $result.Mutations
        }

        $mutantTotal += @($result.Mutations).Count
        $killed = 0
        $invalid = 0
        $survived = @()
        foreach ($mutation in $result.Mutations) {
            switch ($mutation.Status) {
                'killed' { $killed++ }
                'invalid' { $invalid++ }
                'checked' {
                    $killed++
                    $checkedTotal++
                    Write-Output "  ✓ $id ← $($mutation.Rule)，检查构建在 $($mutation.Detail)"
                }
                'survived' {
                    $survived += $mutation.Rule
                    $survivors += "  ⚠ $id ← $($mutation.Rule)：命中第 $($mutation.Line) 行  $($mutation.Context)"
                }
                'error' { $errors += "$id ← $($mutation.Rule)，$($mutation.Detail)" }
                default { throw "$id 的变异 $($mutation.Rule) 未完成" }
            }
        }
        Write-Output ("{0}: killed={1} invalid={2} survived=[{3}]" -f $id, $killed, $invalid, ($survived -join ', '))
        $killedTotal += $killed
        $invalidTotal += $invalid
    }
    Write-Output ""
    Write-Output "════ 存活变异汇总（需结合题面范围判断）════"
    if ($survivors.Count) {
        $survivors | Write-Output
    } else {
        Write-Output "  无可编译且完成检查的存活变异 ✓"
    }
    Write-Output "总击杀变异体: $killedTotal（另有 $invalidTotal 个变异体编译不过，不计入）"
    Write-Output "检查构建额外检出: $checkedTotal"
    $errors | ForEach-Object { Write-Output "  ✗ 检查构建未完成 $_" }
    $failed = $errors.Count -gt 0
    if ($mutantTotal -eq 0) {
        Write-Output "  · 变异测试状态 incomplete：本次没有生成任何变异体，不能把空跑当作通过"
        $incomplete = $true
    } elseif (($killedTotal + $survivors.Count + $checkedTotal) -eq 0 -and $invalidTotal -gt 0) {
        Write-Output "  · 变异测试状态 incomplete：所有变异体都未能编译，未形成可测试结果"
        $incomplete = $true
    }
} catch {
    Write-Output "  ✗ 变异测试未完成：$($_.Exception.Message)"
    $failed = $true
} finally {
    $resolvedWork = (Resolve-Path -LiteralPath $work).ProviderPath
    if ((Split-Path -Parent $resolvedWork) -ine $tempRoot -or (Split-Path -Leaf $resolvedWork) -cne $workName -or
        ((Get-Item -LiteralPath $resolvedWork -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "无法核对变异测试临时目录"
    }
    Remove-Item -LiteralPath $resolvedWork -Recurse -Force -ErrorAction SilentlyContinue
}
if ($failed) { exit 1 }
if ($incomplete) { exit 2 }
exit 0
