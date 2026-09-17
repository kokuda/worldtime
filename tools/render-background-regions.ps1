param(
  [string]$AtlasDir = "$PSScriptRoot\..\docs\background-regions",
  [string]$OutDir = "$PSScriptRoot\..\_investigate\background-regions"
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = Join-Path $PSScriptRoot '..\assets\common.r\background.png'
$atlas = Get-Content -LiteralPath (Join-Path $AtlasDir 'regions.json') -Raw | ConvertFrom-Json
$masks = Get-Content -LiteralPath (Join-Path $AtlasDir 'masks.json') -Raw | ConvertFrom-Json
$hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
if ($hash -ne $atlas.source.sha256) { throw 'Atlas source hash is stale. Run measure-background.js first.' }
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$image = [System.Drawing.Bitmap]::new($source)
$font = [System.Drawing.Font]::new('Consolas', 16, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$small = [System.Drawing.Font]::new('Consolas', 13, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$title = [System.Drawing.Font]::new('Consolas', 21, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$white = [System.Drawing.Brushes]::White
$gray = [System.Drawing.Brushes]::LightGray
$palette = @('#ef70ff', '#57e5ff', '#68ff90', '#ffe264')

function Set-PixelRendering($graphics) {
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
}

try {
  $scale = 2
  $left = 55
  $top = 95
  $canvas = [System.Drawing.Bitmap]::new(1035, 1210)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  try {
    $g.Clear([System.Drawing.Color]::FromArgb(24, 27, 32))
    Set-PixelRendering $g
    $g.DrawString('SOURCE PNG COORDINATES - not screenshot coordinates', $title, $white, 20, 14)
    $g.DrawString('466 x 466 | 2x nearest-neighbor | boxes are NOT edit masks', $font, $gray, 20, 45)
    $g.DrawImage($image, [System.Drawing.Rectangle]::new($left, $top, 932, 932), 0, 0, 466, 466, [System.Drawing.GraphicsUnit]::Pixel)
    $gridPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(70, 170, 170, 170), 1)
    $boxPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(160, 221, 158, 100), 1)
    try {
      for ($v = 0; $v -le 450; $v += 50) {
        $sx = $left + $scale * $v
        $sy = $top + $scale * $v
        $g.DrawLine($gridPen, $sx, $top, $sx, $top + 932)
        $g.DrawLine($gridPen, $left, $sy, $left + 932, $sy)
        $g.DrawString("$v", $small, $gray, $sx - 10, $top - 22)
        $g.DrawString("$v", $small, $gray, 20, $sy - 7)
      }
      foreach ($label in $atlas.labels) {
        $b = $label.bbox
        $g.DrawRectangle($boxPen, ($left + $scale * $b[0]), ($top + $scale * $b[1]), ($scale * $b[2]), ($scale * $b[3]))
      }
    } finally { $gridPen.Dispose(); $boxPen.Dispose() }
    for ($j = 0; $j -lt $atlas.panels.Count; $j++) {
      $panel = $atlas.panels[$j]
      $color = [System.Drawing.ColorTranslator]::FromHtml($palette[$j])
      $pen = [System.Drawing.Pen]::new($color, 1)
      $brush = [System.Drawing.SolidBrush]::new($color)
      try {
        $runs = $masks.($panel.id).footprintRuns
        foreach ($run in $runs) {
          $y = $top + $scale * $run[0]
          $g.DrawLine($pen, ($left + $scale * $run[1]), $y, ($left + $scale * $run[1]), ($y + 1))
          $g.DrawLine($pen, ($left + $scale * ($run[2] + 1)), $y, ($left + $scale * ($run[2] + 1)), ($y + 1))
        }
        foreach ($run in @($runs[0], $runs[$runs.Count - 1])) {
          $y = $top + $scale * $run[0]
          $g.DrawLine($pen, ($left + $scale * $run[1]), $y, ($left + $scale * ($run[2] + 1)), $y)
        }
        $b = $panel.bbox
        $g.DrawString($panel.id, $title, $brush, ($left + $scale * $b[0] + 10), ($top + $scale * ($b[1] + $b[3] / 2)))
        $g.DrawString(('{0}: [{1}] {2}' -f $panel.id, ($b -join ', '), $panel.name), $font, $brush, 20, (1040 + $j * 25))
      } finally { $pen.Dispose(); $brush.Dispose() }
    }
    $centers = @(
      @{ Point = $atlas.analogComparison.backgroundCenter; Color = '#57e5ff' },
      @{ Point = $atlas.analogComparison.livePivot; Color = '#ff6d71' }
    )
    foreach ($center in $centers) {
      $pen = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml($center.Color), 2)
      try {
        $x = $left + $scale * $center.Point[0]; $y = $top + $scale * $center.Point[1]
        $g.DrawLine($pen, $x - 7, $y, $x + 7, $y)
        $g.DrawLine($pen, $x, $y - 7, $x, $y + 7)
      } finally { $pen.Dispose() }
    }
    $g.DrawString('Cyan cross: baked dial (326,152). Red cross: live pivot (316,148).', $font, $white, 20, 1150)
    $g.DrawString("Panel outlines: $($atlas.method.foreground). Pale boxes: printed text/marks.", $small, $gray, 20, 1178)
    $canvas.Save((Join-Path $OutDir 'overview.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $g.Dispose(); $canvas.Dispose() }

  $cols = 3; $cellWidth = 610
  $rowHeights = @()
  for ($i = 0; $i -lt $atlas.labels.Count; $i += $cols) {
    $maxHeight = 0
    for ($j = $i; $j -lt [Math]::Min($i + $cols, $atlas.labels.Count); $j++) {
      $maxHeight = [Math]::Max($maxHeight, $atlas.labels[$j].bbox[3] * 2)
    }
    $rowHeights += $maxHeight + 85
  }
  $sheetHeight = 70 + ($rowHeights | Measure-Object -Sum).Sum
  $canvas = [System.Drawing.Bitmap]::new(($cols * $cellWidth), [int]$sheetHeight)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  try {
    $g.Clear([System.Drawing.Color]::FromArgb(24, 27, 32)); Set-PixelRendering $g
    $g.DrawString('PRINTED LABELS / MARKS - current art | candidate mask (2x, no smoothing)', $title, $white, 15, 10)
    $g.DrawString("White mask pixels: $($atlas.method.foreground); not a solid-fill or antialiasing mask.", $font, $gray, 15, 40)
    $y = 70
    for ($row = 0; $row -lt $rowHeights.Count; $row++) {
      for ($col = 0; $col -lt $cols; $col++) {
        $index = $row * $cols + $col
        if ($index -ge $atlas.labels.Count) { break }
        $label = $atlas.labels[$index]; $b = $label.bbox; $x = $col * $cellWidth + 12
        $g.DrawString("$($label.id)  $($label.name)", $font, $white, $x, $y + 4)
        $g.DrawString(('bbox [{0}] / {1} px' -f ($b -join ', '), $label.area), $small, $gray, $x, $y + 27)
        $g.DrawImage($image, [System.Drawing.Rectangle]::new($x, ($y + 54), ($b[2] * 2), ($b[3] * 2)), $b[0], $b[1], $b[2], $b[3], [System.Drawing.GraphicsUnit]::Pixel)
        $candidate = [System.Drawing.Bitmap]::new([int]$b[2], [int]$b[3])
        try {
          foreach ($run in $masks.($label.id).foregroundRuns) {
            for ($px = $run[1]; $px -le $run[2]; $px++) {
              $candidate.SetPixel(($px - $b[0]), ($run[0] - $b[1]), [System.Drawing.Color]::White)
            }
          }
          $g.DrawImage($candidate, [System.Drawing.Rectangle]::new(($x + 310), ($y + 54), ($b[2] * 2), ($b[3] * 2)), 0, 0, $b[2], $b[3], [System.Drawing.GraphicsUnit]::Pixel)
        } finally { $candidate.Dispose() }
      }
      $y += $rowHeights[$row]
    }
    $canvas.Save((Join-Path $OutDir 'labels.png'), [System.Drawing.Imaging.ImageFormat]::Png)
  } finally { $g.Dispose(); $canvas.Dispose() }
} finally {
  $image.Dispose(); $font.Dispose(); $small.Dispose(); $title.Dispose()
}
Write-Output "Rendered disposable overview.png and labels.png in $OutDir"
