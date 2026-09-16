param([string]$Out = "$PSScriptRoot\..\assets\common.r\city-glyphs")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = (Resolve-Path "$PSScriptRoot\..").Path
$config = Get-Content -LiteralPath "$root\utils\config\constants.js" -Raw
function Constant([string]$Name) {
  $match = [regex]::Match($config, "export const $Name = ([^;]+);")
  if (-not $match.Success) { throw "Missing constant $Name" }
  return $match.Groups[1].Value.Trim('"')
}
$size = [int](Constant 'WORLD_CITY_GLYPH_SIZE')
$canvas = [int](Constant 'WORLD_CITY_GLYPH_CANVAS')
$ink = [Convert]::ToInt32((Constant 'COLOR_INK').Substring(2), 16)
$characters = Constant 'WORLD_CITY_CHARACTERS'
$fontPath = Join-Path "$root\assets\common.r" (Constant 'FONT_14SEG')
$fonts = New-Object System.Drawing.Text.PrivateFontCollection
$fonts.AddFontFile($fontPath)
$family = $fonts.Families[0]
$style = [System.Drawing.FontStyle]::Bold
if (-not $family.IsStyleAvailable($style)) { throw "Bold style missing in $fontPath" }
$format = [System.Drawing.StringFormat]::GenericTypographic.Clone()
$reference = New-Object System.Drawing.Drawing2D.GraphicsPath
$reference.AddString('8', $family, [int]$style, $size, [System.Drawing.PointF]::Empty, $format)
$bounds = $reference.GetBounds()
$offsetY = $canvas / 2 - ($bounds.Y + $bounds.Height / 2)
$reference.Dispose()
New-Item -ItemType Directory -Path $Out -Force | Out-Null
$brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, ($ink -shr 16) -band 255, ($ink -shr 8) -band 255, $ink -band 255))
try {
  foreach ($character in $characters.ToCharArray()) {
    $large = New-Object System.Drawing.Bitmap(($canvas * 4), ($canvas * 4))
    $graphics = [System.Drawing.Graphics]::FromImage($large)
    $outline = New-Object System.Drawing.Drawing2D.GraphicsPath
    try {
      $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
      if ($character -ne ' ') {
        $outline.AddString([string]$character, $family, [int]$style, $size, [System.Drawing.PointF]::Empty, $format)
        if ($outline.PointCount -eq 0) { throw "Missing glyph: $character" }
        $glyphBounds = $outline.GetBounds()
        $graphics.ScaleTransform(4, 4)
        $graphics.TranslateTransform(($canvas / 2 - ($glyphBounds.X + $glyphBounds.Width / 2)), $offsetY)
        $graphics.FillPath($brush, $outline)
      }
      $image = New-Object System.Drawing.Bitmap($canvas, $canvas)
      $target = [System.Drawing.Graphics]::FromImage($image)
      try {
        $target.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $target.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $target.DrawImage($large, (New-Object System.Drawing.Rectangle(0, 0, $canvas, $canvas)))
        # Keep one ink colour; only alpha carries antialiased font coverage.
        for ($y = 0; $y -lt $canvas; $y++) {
          for ($x = 0; $x -lt $canvas; $x++) {
            $alpha = $image.GetPixel($x, $y).A
            if ($alpha -gt 0) {
              $image.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($alpha, $brush.Color))
            }
          }
        }
        $name = '{0}.png' -f [int][char]$character
        $image.Save((Join-Path $Out $name), [System.Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $target.Dispose()
        $image.Dispose()
      }
    } finally {
      $outline.Dispose()
      $graphics.Dispose()
      $large.Dispose()
    }
  }
} finally {
  $brush.Dispose()
  $format.Dispose()
  $fonts.Dispose()
}
Write-Output "Rendered $($characters.Length) DSEG glyphs at size $size on ${canvas}px rotation-safe canvases."
