// Regenerates the app icons from assets/icon-source.png:
//   assets/icon.png       256x256  (window / installer / taskbar)
//   assets/tray-icon.png  32x32    (system tray)
// Center-crops the source to a square and downsamples it with GDI+ (no extra deps).
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const assetsDir = path.join(__dirname, '..', 'assets');
const sourcePath = path.join(assetsDir, 'icon-source.png');
const iconPath = path.join(assetsDir, 'icon.png');
const trayPath = path.join(assetsDir, 'tray-icon.png');

if (!fs.existsSync(sourcePath)) {
  console.error('Missing assets/icon-source.png — put the source image there first.');
  process.exit(1);
}

const psScript = `
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('${sourcePath}')
$side = [Math]::Min($src.Width, $src.Height)
$sx = [int](($src.Width - $side) / 2)
$sy = [int](($src.Height - $side) / 2)
$targets = @(
  @{ Size = 256; Out = '${iconPath}' },
  @{ Size = 32;  Out = '${trayPath}' }
)
foreach ($t in $targets) {
  $bmp = New-Object System.Drawing.Bitmap($t.Size, $t.Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $dest = New-Object System.Drawing.Rectangle(0, 0, $t.Size, $t.Size)
  $g.DrawImage($src, $dest, $sx, $sy, $side, $side, [System.Drawing.GraphicsUnit]::Pixel)
  $bmp.Save($t.Out, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Output ("wrote " + $t.Out + " (" + $t.Size + "x" + $t.Size + ")")
}
$src.Dispose()
`;

const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
  encoding: 'utf8'
});

if (result.status !== 0) {
  console.error(result.stderr || 'PowerShell icon generation failed.');
  process.exit(1);
}
process.stdout.write(result.stdout);
