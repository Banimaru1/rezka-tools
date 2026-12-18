# Лог интернета на самом ПК: раз в N мс пингует роутер, 1.1.1.1, 8.8.8.8 и (если задан) сервер CDN rezka,
# раз в 10 с читает уровень Wi-Fi. Пишет CSV в tools\logs\ — его можно наложить на график в журнале расширения.
# Запуск: двойной клик по netwatch.cmd, или
#   powershell -NoProfile -ExecutionPolicy Bypass -File netwatch.ps1 -CdnHost p8.example-cdn.net
param(
    [int]$IntervalMs = 2000,
    [string]$CdnHost = "",
    [string]$OutDir = (Join-Path $PSScriptRoot "logs")
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $OutDir | Out-Null
$file = Join-Path $OutDir ("netwatch-" + (Get-Date -Format "yyyy-MM-dd_HH-mm") + ".csv")

$gw = $null
try {
    $gw = (Get-NetRoute -DestinationPrefix "0.0.0.0/0" | Sort-Object RouteMetric | Select-Object -First 1).NextHop
} catch {}
if (-not $gw -or $gw -eq "0.0.0.0") { $gw = $null }

$targets = [ordered]@{ gateway = $gw; inet1 = "1.1.1.1"; inet2 = "8.8.8.8"; cdn = $(if ($CdnHost) { $CdnHost } else { $null }) }

"time,gateway_ms,inet1_ms,inet2_ms,cdn_ms,wifi_pct" | Set-Content -Path $file -Encoding ASCII

Write-Host "Пишу в $file" -ForegroundColor Cyan
Write-Host ("Роутер: {0}   CDN: {1}   интервал: {2} мс   (Ctrl+C — стоп)" -f ($(if ($gw) { $gw } else { "не найден" })), ($(if ($CdnHost) { $CdnHost } else { "не задан" })), $IntervalMs)
Write-Host ""

function Get-WifiSignal {
    try {
        $out = netsh wlan show interfaces 2>$null
        foreach ($line in $out) { if ($line -match ':\s*(\d{1,3})\s*%') { return [int]$Matches[1] } }
    } catch {}
    return $null
}

$stats = @{}
foreach ($k in $targets.Keys) { $stats[$k] = @{ sent = 0; lost = 0; sum = 0 } }
$wifi = Get-WifiSignal
$i = 0
$lastSummary = Get-Date

while ($true) {
    $started = Get-Date
    $tasks = [ordered]@{}
    foreach ($k in $targets.Keys) {
        $t = $targets[$k]
        if ($t) {
            try { $tasks[$k] = (New-Object System.Net.NetworkInformation.Ping).SendPingAsync($t, 1000) } catch { $tasks[$k] = $null }
        }
    }
    $res = @{}
    foreach ($k in $targets.Keys) {
        if (-not $targets[$k]) { $res[$k] = ""; continue }
        $task = $tasks[$k]
        $ms = -1
        try {
            if ($task) {
                [void]$task.Wait(1500)
                if ($task.IsCompleted -and -not $task.IsFaulted -and $task.Result.Status -eq "Success") { $ms = [int]$task.Result.RoundtripTime }
            }
        } catch {}
        $res[$k] = $ms
        $stats[$k].sent++
        if ($ms -lt 0) { $stats[$k].lost++ } else { $stats[$k].sum += $ms }
    }
    if ($i % 5 -eq 0) { $wifi = Get-WifiSignal }
    $i++

    $line = "{0},{1},{2},{3},{4},{5}" -f $started.ToString("yyyy-MM-ddTHH:mm:ss.fffzzz"), $res.gateway, $res.inet1, $res.inet2, $res.cdn, $wifi
    Add-Content -Path $file -Value $line -Encoding ASCII

    $bad = $false
    $parts = foreach ($k in $targets.Keys) {
        if ($targets[$k]) {
            $v = $res[$k]
            if ($v -lt 0 -or ($k -eq "gateway" -and $v -gt 50) -or $v -gt 300) { $bad = $true }
            "{0} {1}" -f $k, $(if ($v -lt 0) { "ПОТЕРЯ" } else { "$v мс" })
        }
    }
    $msg = "{0}  {1}{2}" -f $started.ToString("HH:mm:ss"), ($parts -join "   "), $(if ($wifi -ne $null) { "   wifi $wifi%" } else { "" })
    if ($bad) { Write-Host $msg -ForegroundColor Red } else { Write-Host $msg -ForegroundColor DarkGray }

    if (((Get-Date) - $lastSummary).TotalMinutes -ge 5) {
        $lastSummary = Get-Date
        $sum = foreach ($k in $targets.Keys) {
            $s = $stats[$k]
            if ($s.sent) {
                $ok = $s.sent - $s.lost
                "{0}: потери {1:N1}%, средний {2} мс" -f $k, (100 * $s.lost / $s.sent), $(if ($ok) { [int]($s.sum / $ok) } else { "—" })
            }
        }
        Write-Host ("--- за всё время: " + ($sum -join " | ")) -ForegroundColor Cyan
    }

    $left = $IntervalMs - ((Get-Date) - $started).TotalMilliseconds
    if ($left -gt 0) { Start-Sleep -Milliseconds ([int]$left) }
}
