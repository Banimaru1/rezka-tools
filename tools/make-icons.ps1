# Рисует значки расширения (icons/16, 32, 48, 128.png).
# Идея: «перемотка вперёд» над полосой серии, где один кусок (заставка) перепрыгнут дугой.
# Рисуем в 8 раз крупнее и уменьшаем — так края получаются гладкими. Для 16 и 32 — упрощённый вариант без полосы.
param([string]$Out = (Join-Path $PSScriptRoot "..\icons"))
Add-Type -AssemblyName System.Drawing

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure(); return $p
}

function Draw([int]$S, [bool]$detailed) {
  $bmp = New-Object Drawing.Bitmap $S, $S
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'; $g.Clear([Drawing.Color]::Transparent)

  # фон: скруглённый квадрат с диагональным градиентом (глубокий синий → лазурь rezka)
  $bgPath = New-RoundRect 0 0 ($S - 1) ($S - 1) ($S * 0.23)
  $lg = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.PointF 0, 0), (New-Object Drawing.PointF $S, $S),
    ([Drawing.Color]::FromArgb(255, 9, 52, 84)), ([Drawing.Color]::FromArgb(255, 18, 146, 204))
  $g.FillPath($lg, $bgPath)
  # мягкий блик сверху
  $hl = New-Object Drawing.Drawing2D.LinearGradientBrush (New-Object Drawing.PointF 0, 0), (New-Object Drawing.PointF 0, ($S * 0.55)),
    ([Drawing.Color]::FromArgb(46, 255, 255, 255)), ([Drawing.Color]::FromArgb(0, 255, 255, 255))
  $g.FillPath($hl, $bgPath)

  $white = [Drawing.Color]::FromArgb(255, 255, 255, 255)
  $wb = New-Object Drawing.SolidBrush $white
  $round = New-Object Drawing.Pen $white, ($S * 0.035)
  $round.LineJoin = 'Round'

  if ($detailed) { $cy = $S * 0.40; $gh = $S * 0.34 } else { $cy = $S * 0.5; $gh = $S * 0.46 }
  # значок «следующий»: треугольник + планка
  $x0 = $S * 0.5 - $gh * 0.62
  $tri = [Drawing.PointF[]]@(
    (New-Object Drawing.PointF $x0, ($cy - $gh / 2)),
    (New-Object Drawing.PointF ($x0 + $gh * 0.86), $cy),
    (New-Object Drawing.PointF $x0, ($cy + $gh / 2)))
  $g.FillPolygon($wb, $tri); $g.DrawPolygon($round, $tri)
  $barW = $gh * 0.2
  $bar = New-RoundRect ($x0 + $gh * 0.98) ($cy - $gh / 2 - $S * 0.012) $barW ($gh + $S * 0.024) ($barW / 2)
  $g.FillPath($wb, $bar)

  if ($detailed) {
    # полоса серии: тусклая дорожка, перепрыгнутый кусок и дуга над ним
    $ty = $S * 0.76; $th = $S * 0.055
    $track = New-RoundRect ($S * 0.2) ($ty - $th / 2) ($S * 0.6) $th ($th / 2)
    $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(90, 255, 255, 255))), $track)
    $seg = New-RoundRect ($S * 0.42) ($ty - $th / 2) ($S * 0.18) $th ($th / 2)
    $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 125, 211, 252))), $seg)
    $played = New-RoundRect ($S * 0.2) ($ty - $th / 2) ($S * 0.2) $th ($th / 2)
    $g.FillPath($wb, $played)
    $arc = New-Object Drawing.Pen $white, ($S * 0.03)
    $arc.StartCap = 'Round'; $arc.EndCap = 'Round'
    $g.DrawArc($arc, ($S * 0.385), ($ty - $S * 0.115), ($S * 0.25), ($S * 0.2), 190, 160)
  }
  $g.Dispose(); return $bmp
}

function Save([int]$size, [bool]$detailed) {
  $big = Draw ($size * 8) $detailed
  $small = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($small)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'AntiAlias'; $g.PixelOffsetMode = 'HighQuality'
  $g.Clear([Drawing.Color]::Transparent)
  $g.DrawImage($big, 0, 0, $size, $size)
  $g.Dispose(); $big.Dispose()
  New-Item -ItemType Directory -Force $Out | Out-Null
  $small.Save((Join-Path $Out "$size.png"), [Drawing.Imaging.ImageFormat]::Png); $small.Dispose()
}

Save 16 $false
Save 32 $false
Save 48 $true
Save 128 $true
Save 512 $true   # для README / страниц
