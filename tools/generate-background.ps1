<#
.SYNOPSIS
  End-to-end generator for the Casio watchface background (assets/common.r/background.png).

.DESCRIPTION
  Runs the historical three-step base pipeline, from the reference render to a
  blanked face. Later cleanup, recoloring and inner shadows are not reproduced.

    1. CROP + SCALE   tools/crop-face.ps1
         Crop the square dial region from reference/casio-reference-original.png
         (center 384,324, radius 262) and scale to 466x466 with bicubic. Radius
         controls zoom; see crop-face.ps1.
    2. BLANK PANELS   tools/blank-panels.js  (Node)
         Auto-detect the three DYNAMIC LCD panels (top-left date/weather, right
         analog dial, bottom digital) and flood-fill each with a solid lit LCD
         colour, erasing the reference photo's baked readouts. The world-map
         panel is left intact (static decoration).
    3. ROUND MASK
         Black out everything outside the round display (radius 233 about the
         466 centre) so the corners match the physical round screen.

  Running with no arguments overwrites the asset with the historical base.
  Use -Out for inspection. See docs/background-regions for current measurements.
  Lower -Radius to zoom in and shrink the black border (stays sharp down to
  ~233; add -Sharpen below that).

  Requirements (both present on the dev box): Windows PowerShell + System.Drawing
  for steps 1 & 3, and Node.js for step 2. No third-party packages.

.PARAMETER Radius
  Zoom crop half-side in source px. Default 262 (current). Lower = zoom in.

.PARAMETER CenterX / CenterY
  Crop centre in source px. Default (384, 324).

.PARAMETER Sharpen
  Unsharp amount passed to crop-face.ps1 (default 0). Use ~0.6 if Radius < 233.

.PARAMETER MaskRadius
  Round-mask radius in output px (default 233 = inscribed circle). 0 disables.

.PARAMETER Out
  Final PNG. Default: assets/common.r/background.png (overwrites the asset).

.PARAMETER KeepTemp
  Keep the intermediate _raw / _blanked files under _investigate for inspection.

.EXAMPLE
  # Inspect the historical base without overwriting the current artwork:
  powershell -File tools\generate-background.ps1 -Out _investigate\generated-base.png

.EXAMPLE
  # Zoom in to reduce the border, preview to a temp file first:
  pwsh tools/generate-background.ps1 -Radius 245 -Out _investigate/preview.png
#>
param(
  [int]   $CenterX    = 384,
  [int]   $CenterY    = 324,
  [int]   $Radius     = 262,
  [int]   $Size       = 466,
  [double]$Sharpen    = 0,
  [int]   $MaskRadius = 233,
  [string]$Out        = "$PSScriptRoot\..\assets\common.r\background.png",
  [switch]$KeepTemp
)

$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\.."
$tmp  = Join-Path $root '_investigate'
if (-not (Test-Path $tmp)) { New-Item -ItemType Directory -Path $tmp -Force | Out-Null }
$raw     = Join-Path $tmp '_gen_raw.png'
$blanked = Join-Path $tmp '_gen_blanked.png'

Write-Output "== Step 1/3: crop + scale (center $CenterX,$CenterY radius $Radius) =="
& powershell -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'crop-face.ps1') `
    -CenterX $CenterX -CenterY $CenterY -Radius $Radius -Size $Size -Sharpen $Sharpen -Out $raw
if ($LASTEXITCODE -ne 0) { throw "crop-face.ps1 failed" }

Write-Output "== Step 2/3: blank dynamic LCD panels (Node) =="
& node (Join-Path $PSScriptRoot 'blank-panels.js') $raw $blanked
if ($LASTEXITCODE -ne 0) { throw "blank-panels.js failed" }

Write-Output "== Step 3/3: round mask (radius $MaskRadius) + save =="
Add-Type -AssemblyName System.Drawing
$img = New-Object System.Drawing.Bitmap $blanked
if ($MaskRadius -gt 0) {
  $cx = ($img.Width - 1) / 2.0; $cy = ($img.Height - 1) / 2.0; $r2 = $MaskRadius * $MaskRadius
  $black = [System.Drawing.Color]::FromArgb(255, 0, 0, 0)
  for ($y = 0; $y -lt $img.Height; $y++) {
    for ($x = 0; $x -lt $img.Width; $x++) {
      $dx = $x - $cx; $dy = $y - $cy
      if (($dx * $dx + $dy * $dy) -gt $r2) { $img.SetPixel($x, $y, $black) }
    }
  }
}
$outDir = Split-Path -Parent $Out
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
$img.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$img.Dispose()

if (-not $KeepTemp) { Remove-Item $raw, $blanked -ErrorAction SilentlyContinue }
Write-Output "Done -> $Out"
