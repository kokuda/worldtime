param([string]$Out = "$PSScriptRoot\..\assets\common.r\icon.png")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$source = [System.Drawing.Image]::FromFile("$PSScriptRoot\..\docs\background-regions\world-clock-device.png")
try {
  if ($source.Width -ne 466 -or $source.Height -ne 466) {
    throw 'The icon source must be the approved 466x466 hardware screenshot.'
  }
  $icon = New-Object System.Drawing.Bitmap(248, 248)
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($icon)
    try {
      $graphics.Clear([System.Drawing.Color]::Black)
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $graphics.DrawImage($source, (New-Object System.Drawing.Rectangle(0, 0, 248, 248)))
    } finally {
      $graphics.Dispose()
    }
    $icon.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
  } finally {
    $icon.Dispose()
  }
} finally {
  $source.Dispose()
}
Write-Output "Generated 248x248 watchface icon from the approved hardware capture: $Out"
