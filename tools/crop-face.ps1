<#
.SYNOPSIS
  Stage 1 of the Casio watchface background pipeline: crop + scale the black
  dial disc out of the reference render into a square 466x466 face.

.DESCRIPTION
  Crops a square region centred on the Casio dial from the reference image and
  scales it to the target size with high-quality bicubic resampling — exactly
  the operation used to produce the committed assets/common.r/background.png.

  The crop is a square of side 2*Radius centred at (CenterX, CenterY) in the
  SOURCE image, scaled to Size x Size. Radius therefore controls ZOOM:
    * larger Radius  -> more of the watch shown -> smaller face / bigger border
    * smaller Radius -> tighter crop -> bigger face / smaller black border
  The committed background uses Radius 262 (a 524 px crop downscaled to 466, so
  it is oversampled and sharp). Native 1:1 is Radius 233 (a 466 px crop). So you
  can ZOOM IN from 262 down toward ~233 and the result stays at or above native
  resolution (still downscaling = no blur). Below ~233 the crop is upscaled and
  softens; -Sharpen then counteracts it with an unsharp mask.

  This is Stage 1 only — it still contains the reference photo's baked LCD
  readouts. Run tools/blank-panels.js afterwards to blank the dynamic panels.
  Use tools/generate-background.ps1 to run both stages (plus the round mask) end
  to end.

.PARAMETER Source
  Reference image. Default: reference/casio-reference-original.png (782x652).

.PARAMETER CenterX / CenterY
  Centre of the crop in source pixels. Default (384, 324) — the dial centre.

.PARAMETER Radius
  Half-side of the square crop in source pixels. Default 262 (current framing).
  Lower it (toward ~233) to zoom in and shrink the black border with no blur.

.PARAMETER Size
  Output edge length in pixels. Default 466 (device resolution).

.PARAMETER Sharpen
  Unsharp-mask amount, 0..~1.5 (0 = off, the default). Only needed if you zoom
  past native (Radius < ~233); ~0.6 keeps the baked background text crisp.

.PARAMETER Out
  Output PNG path. Default: _investigate/_raw_crop.png

.EXAMPLE
  # Reproduce the current framing (Stage 1 of the committed background):
  pwsh tools/crop-face.ps1 -Out _investigate/_raw_crop.png

.EXAMPLE
  # Zoom in to shrink the border, still oversampled so no sharpen needed:
  pwsh tools/crop-face.ps1 -Radius 245 -Out _investigate/_raw_crop.png
#>
param(
  [string]$Source  = "$PSScriptRoot\..\reference\casio-reference-original.png",
  [int]   $CenterX = 384,
  [int]   $CenterY = 324,
  [int]   $Radius  = 262,
  [int]   $Size    = 466,
  [double]$Sharpen = 0,
  [string]$Out     = "$PSScriptRoot\..\_investigate\_raw_crop.png"
)

Add-Type -AssemblyName System.Drawing

$src = New-Object System.Drawing.Bitmap $Source
$dst = New-Object System.Drawing.Bitmap -ArgumentList $Size, $Size
$g   = [System.Drawing.Graphics]::FromImage($dst)
$g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality

$srcRect = New-Object System.Drawing.Rectangle (($CenterX - $Radius), ($CenterY - $Radius), (2 * $Radius), (2 * $Radius))
$dstRect = New-Object System.Drawing.Rectangle 0, 0, $Size, $Size
$g.DrawImage($src, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()

# Optional unsharp mask: dst + amount * (dst - blur(dst)). Blur via a cheap
# box average so this needs no extra libraries.
if ($Sharpen -gt 0) {
  $w = $dst.Width; $h = $dst.Height
  $srcPx = New-Object 'int[,]' $w, $h   # packed RGB
  for ($y = 0; $y -lt $h; $y++) { for ($x = 0; $x -lt $w; $x++) { $p = $dst.GetPixel($x, $y); $srcPx[$x, $y] = ($p.R -shl 16) -bor ($p.G -shl 8) -bor $p.B } }
  $rad = 1
  for ($y = 0; $y -lt $h; $y++) {
    for ($x = 0; $x -lt $w; $x++) {
      $sr = 0; $sg = 0; $sb = 0; $n = 0
      for ($dy = -$rad; $dy -le $rad; $dy++) { for ($dx = -$rad; $dx -le $rad; $dx++) {
        $xx = $x + $dx; $yy = $y + $dy
        if ($xx -ge 0 -and $xx -lt $w -and $yy -ge 0 -and $yy -lt $h) { $v = $srcPx[$xx, $yy]; $sr += ($v -shr 16) -band 255; $sg += ($v -shr 8) -band 255; $sb += $v -band 255; $n++ }
      } }
      $v = $srcPx[$x, $y]
      $or = ($v -shr 16) -band 255; $og = ($v -shr 8) -band 255; $ob = $v -band 255
      $nr = [int]($or + $Sharpen * ($or - $sr / $n)); $ng = [int]($og + $Sharpen * ($og - $sg / $n)); $nb = [int]($ob + $Sharpen * ($ob - $sb / $n))
      $nr = [Math]::Max(0, [Math]::Min(255, $nr)); $ng = [Math]::Max(0, [Math]::Min(255, $ng)); $nb = [Math]::Max(0, [Math]::Min(255, $nb))
      $dst.SetPixel($x, $y, [System.Drawing.Color]::FromArgb(255, $nr, $ng, $nb))
    }
  }
}

$outDir = Split-Path -Parent $Out
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
$dst.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$dst.Dispose(); $src.Dispose()
Write-Output "Cropped face -> $Out  (center $CenterX,$CenterY  radius $Radius  size $Size  sharpen $Sharpen)"
