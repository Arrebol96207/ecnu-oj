# restart.ps1 — 重启当前项目在指定端口上的判题服务。
param(
    [ValidateRange(1, 65535)]
    [int]$Port = $(if ($env:OJ_PORT -and $env:OJ_PORT -ne '0') { [int]$env:OJ_PORT } else { 8207 })
)

$ErrorActionPreference = 'Stop'
$oj = Split-Path $PSScriptRoot -Parent
$base = "http://127.0.0.1:$Port"
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$projectId = & $node -p "require('node:crypto').createHash('sha256').update(require('node:fs').realpathSync(process.argv[1])).digest('hex')" $oj
if ($LASTEXITCODE -ne 0 -or $projectId -notmatch '^[0-9a-f]{64}$') {
    Write-Output '✗ 无法确认当前 OJ 项目。'
    exit 1
}

function Get-LocalListener {
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.LocalAddress -in @('127.0.0.1', '0.0.0.0', '::') }
}
function Test-OjInstance([int]$processId) {
    try {
        $instance = Invoke-RestMethod -Uri "$base/api/instance" -TimeoutSec 2 -MaximumRedirection 0
        return ($instance.app -ceq 'ecnu-oj' -and $instance.project_id -ceq $projectId -and
            $instance.pid -eq $processId)
    } catch { return $false }
}

$started = $null
try {
    $listeners = @(Get-LocalListener)
    if ($listeners.Count) {
        $local = @($listeners | Where-Object LocalAddress -eq '127.0.0.1')
        if ($local.Count -ne 1) {
            throw "端口 $Port 已被其他监听占用。请选用空闲端口。"
        }
        $owner = Get-Process -Id $local[0].OwningProcess
        if ($owner.ProcessName -ne 'node' -or -not (Test-OjInstance $owner.Id)) {
            throw "端口 $Port 上的服务无法确认为本项目。若是旧版 OJ，请在它原来的窗口关闭后再运行。"
        }
        $confirmed = @(Get-LocalListener | Where-Object LocalAddress -eq '127.0.0.1')
        if ($owner.HasExited -or $confirmed.Count -ne 1 -or $confirmed[0].OwningProcess -ne $owner.Id) {
            throw "端口 $Port 的监听已变化，请重试。"
        }
        Stop-Process -InputObject $owner -Force
        if (-not $owner.WaitForExit(5000)) { throw '等待旧实例退出超时。' }
        Write-Output "已停止本项目的旧实例（PID $($owner.Id)）"
    }

    $previousPort = $env:OJ_PORT
    try {
        $env:OJ_PORT = [string]$Port
        $started = Start-Process -FilePath $node -ArgumentList 'server.js' -WorkingDirectory $oj -WindowStyle Hidden -PassThru
    } finally { $env:OJ_PORT = $previousPort }

    $deadline = [DateTime]::UtcNow.AddSeconds(10)
    do {
        if ($started.HasExited) { throw "新实例已退出（退出码 $($started.ExitCode)）。" }
        if (Test-OjInstance $started.Id) {
            Write-Output "✓ 判题服务已就绪 $base"
            exit 0
        }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "等待端口 $Port 上的新实例就绪超时。"
} catch {
    if ($started -and -not $started.HasExited) { Stop-Process -InputObject $started -Force -ErrorAction SilentlyContinue }
    Write-Output "✗ 重启失败 $($_.Exception.Message)"
    exit 1
}
