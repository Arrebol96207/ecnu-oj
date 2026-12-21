# verify-maintenance.ps1 — 回归重启目标、参考程序退出码与浏览器清理
$ErrorActionPreference = 'Stop'
$oj = Split-Path $PSScriptRoot -Parent
$restartScript = Join-Path $PSScriptRoot 'restart.ps1'
$expectedProjectId = & node -p "require('node:crypto').createHash('sha256').update(require('node:fs').realpathSync(process.argv[1])).digest('hex')" $oj
if ($LASTEXITCODE -ne 0 -or $expectedProjectId -notmatch '^[0-9a-f]{64}$') {
    throw '无法为重启回归准备项目标识。'
}

function Test-RestartTarget($testCase) {
    # 只模拟监听和进程操作，即使重启脚本退化为批量停止也不影响系统进程。
    $fixture = [pscustomobject]@{
        Port = 18345
        Old = [pscustomobject]@{ Id=11001; ProcessName='node'; HasExited=$false }
        Started = [pscustomobject]@{ Id=11005; HasExited=$false }
        Stops = [Collections.Generic.List[int]]::new()
        Starts = 0
    }
    $fixture.Old | Add-Member -MemberType ScriptMethod -Name WaitForExit -Value { param($timeout) $this.HasExited }

    function Get-NetTCPConnection {
        [CmdletBinding()]
        param([int]$LocalPort, [string]$State)
        if ($LocalPort -ne $fixture.Port -or $State -ne 'Listen') { throw '查询了其他端口或连接状态。' }
        if (-not $fixture.Old.HasExited) {
            [pscustomobject]@{ LocalAddress='127.0.0.1'; OwningProcess=$fixture.Old.Id }
        }
    }
    function Get-Process {
        [CmdletBinding()]
        param([int]$Id)
        if ($Id -ne $fixture.Old.Id) { throw '查询了其他进程。' }
        $fixture.Old
    }
    function Get-CimInstance {
        [CmdletBinding()]
        param([string]$ClassName, [string]$Filter)
        [pscustomobject]@{ ProcessId=11002; CommandLine='node C:\fixture\other-app\server.js' }
        [pscustomobject]@{ ProcessId=11003; CommandLine='node C:\fixture\other-oj\server.js' }
    }
    function Invoke-RestMethod {
        [CmdletBinding()]
        param([string]$Uri, [int]$TimeoutSec, [int]$MaximumRedirection)
        if ($Uri -cne "http://127.0.0.1:$($fixture.Port)/api/instance") { throw '身份请求未发到测试端口。' }
        if ($fixture.Starts) {
            return [pscustomobject]@{ app='ecnu-oj'; project_id=$expectedProjectId; pid=$fixture.Started.Id }
        }
        if ($null -eq $testCase.Instance) { throw '404' }
        $testCase.Instance
    }
    function Stop-Process {
        [CmdletBinding()]
        param([object]$InputObject, [int[]]$Id, [switch]$Force)
        if ($InputObject) { $Id = $InputObject.Id }
        foreach ($stopped in $Id) { $fixture.Stops.Add($stopped) }
        if ($Id -contains $fixture.Old.Id) { $fixture.Old.HasExited = $true }
        if ($Id -contains $fixture.Started.Id) { $fixture.Started.HasExited = $true }
    }
    function Start-Process {
        [CmdletBinding()]
        param([string]$FilePath, [string]$ArgumentList, [string]$WorkingDirectory, [string]$WindowStyle, [switch]$PassThru)
        $fixture.Starts++
        if ($WorkingDirectory -cne $oj -or $ArgumentList -cne 'server.js' -or $env:OJ_PORT -ne $fixture.Port) {
            throw '新服务的路径或端口不匹配。'
        }
        $fixture.Started
    }

    $previousPort = $env:OJ_PORT
    try {
        $env:OJ_PORT = '18099'
        $messages = @(& $restartScript -Port $fixture.Port)
        $status = $LASTEXITCODE
        if ($status -ne $testCase.ExitCode -or $fixture.Starts -ne $testCase.Starts -or
            ($fixture.Stops -join ',') -ne $testCase.Stops -or $env:OJ_PORT -ne '18099') {
            throw "重启回归失败（$($testCase.Name)）：退出 $status，停止 $($fixture.Stops -join ',')，启动 $($fixture.Starts)。$($messages -join ' ')"
        }
    } finally { $env:OJ_PORT = $previousPort }
}

$cases = @(
    @{ Name='本项目'; Instance=@{ app='ecnu-oj'; project_id=$expectedProjectId; pid=11001 }; ExitCode=0; Stops='11001'; Starts=1 }
    @{ Name='其他项目'; Instance=@{ app='ecnu-oj'; project_id=('0' * 64); pid=11001 }; ExitCode=1; Stops=''; Starts=0 }
    @{ Name='PID 不一致'; Instance=@{ app='ecnu-oj'; project_id=$expectedProjectId; pid=11999 }; ExitCode=1; Stops=''; Starts=0 }
    @{ Name='缺少身份接口'; Instance=$null; ExitCode=1; Stops=''; Starts=0 }
)
foreach ($case in $cases) { Test-RestartTarget $case }
Write-Output '  ✓ 重启目标校验           匹配指定端口、项目及 PID 才重启'

$tempRoot = (Resolve-Path -LiteralPath $env:TEMP).ProviderPath
$work = Join-Path $tempRoot ("oj-maintenance-" + [Guid]::NewGuid().ToString('N'))
$previousTemp, $previousTmp, $previousTmpDir, $previousChrome = $env:TEMP, $env:TMP, $env:TMPDIR, $env:CHROME_PATH
Push-Location
try {
    $reference = Join-Path $work 'reference'
    $browserTemp = Join-Path $work 'browser'
    $referenceTools = Join-Path $reference 'tools'
    $referenceProblems = Join-Path $reference 'problems'
    $referenceBinaries = Join-Path $reference 'ref-bin'
    $referenceTemp = Join-Path $reference 'tmp'
    New-Item -ItemType Directory -Path $browserTemp, $referenceTools, $referenceProblems, $referenceBinaries, $referenceTemp -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'verify-full.ps1') -Destination $referenceTools
    '{"tests":[{"input":"","output":"expected"}]}' |
        Set-Content -LiteralPath (Join-Path $referenceProblems 'nonzero.json') -Encoding UTF8
    $source = Join-Path $reference 'nonzero.cpp'
    '#include <cstdio>', 'int main() { std::puts("expected"); return 7; }' | Set-Content -LiteralPath $source -Encoding ASCII
    $binary = Join-Path $referenceBinaries 'nonzero.exe'
    & g++ $source -o $binary
    if ($LASTEXITCODE -ne 0) { throw '无法编译参考程序回归样本。' }

    $env:TEMP = $referenceTemp
    $messages = @(& (Join-Path $referenceTools 'verify-full.ps1'))
    if ($LASTEXITCODE -ne 1 -or ($messages -join ' ') -notmatch 'nonzero test-1.*异常退出（退出码 7）') {
        throw "参考程序以非零退出码结束时应判失败。$($messages -join ' ')"
    }
    Write-Output '  ✓ 参考程序异常退出        输出相符但退出码为 7，复跑确实报失败'

    $env:TEMP = $env:TMP = $env:TMPDIR = $browserTemp
    $env:CHROME_PATH = Join-Path $browserTemp 'missing-chrome.exe'
    $messages = @(& node (Join-Path $PSScriptRoot 'verify-ui.mjs'))
    if ($LASTEXITCODE -ne 2 -or ($messages -join ' ') -notmatch '浏览器临时目录已清理' -or
        @(Get-ChildItem -LiteralPath $browserTemp -Force).Count -ne 0) {
        throw "浏览器启动失败后应报告失败并清理临时目录。$($messages -join ' ')"
    }
    Write-Output '  ✓ 浏览器启动失败后清理     资料目录已删除'
} finally {
    $env:TEMP, $env:TMP, $env:TMPDIR, $env:CHROME_PATH = $previousTemp, $previousTmp, $previousTmpDir, $previousChrome
    Pop-Location
    if (Test-Path -LiteralPath $work) {
        $owned = Get-Item -LiteralPath $work
        if ($owned.FullName -ne $work -or $owned.Parent.FullName -ne $tempRoot -or
            $owned.Name -notlike 'oj-maintenance-*' -or ($owned.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw '无法确认维护回归临时目录归属。'
        }
        Remove-Item -LiteralPath $owned.FullName -Recurse -Force
    }
}
exit 0
