# Genera los íconos de la app a partir del ícono oficial del área de Producción
# (fuentes/icono-oficial-produccion.png, 1254×1254, esquinas transparentes) sin recortarlo ni retocarlo.
# Uso: powershell -ExecutionPolicy Bypass -File tools\iconos.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, WindowsBase
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$src = Join-Path $raiz 'fuentes\icono-oficial-produccion.png'
$s = [IO.File]::OpenRead($src)
$dec = [Windows.Media.Imaging.BitmapDecoder]::Create($s, 'None', 'OnLoad'); $orig = $dec.Frames[0]; $s.Close()

function Guardar($bmp, $ruta) {
  $enc = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
  New-Item -ItemType Directory -Force (Split-Path $ruta) | Out-Null
  $o = [IO.File]::Create($ruta); $enc.Save($o); $o.Close()
}
# Escalado de alta calidad (Fant) y, si se pide, fondo opaco (iPhone no admite transparencia)
function Icono([int]$lado, [string]$ruta, [string]$fondo = '') {
  $dv = New-Object Windows.Media.DrawingVisual
  $dc = $dv.RenderOpen()
  if ($fondo) { $dc.DrawRectangle((New-Object Windows.Media.SolidColorBrush ([Windows.Media.ColorConverter]::ConvertFromString($fondo))), $null, (New-Object Windows.Rect 0, 0, $lado, $lado)) }
  [Windows.Media.RenderOptions]::SetBitmapScalingMode($dv, 'Fant')
  $dc.DrawImage($orig, (New-Object Windows.Rect 0, 0, $lado, $lado))
  $dc.Close()
  $rtb = New-Object Windows.Media.Imaging.RenderTargetBitmap $lado, $lado, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
  $rtb.Render($dv)
  Guardar $rtb (Join-Path $raiz $ruta)
}
foreach ($n in 192, 256, 384, 512) { Icono $n "public\notif\icono-$n.png" }
Icono 180 'public\notif\apple-180.png' '#2D8A1F'
Icono 180 'public\apple-touch-icon.png' '#2D8A1F'
Icono 128 'public\img\app-icon-128.png'
Icono 64 'public\img\favicon-64.png'
Icono 32 'public\icons\favicon-32.png'
Icono 512 'fuentes\icono-oficial-512.png'
Icono 256 'fuentes\icono-oficial-256.png'

# favicon.ico con PNG de 16 a 256
$tam = 16, 32, 48, 64, 128, 256
$datos = foreach ($t in $tam) {
  $dv = New-Object Windows.Media.DrawingVisual; $dc = $dv.RenderOpen(); [Windows.Media.RenderOptions]::SetBitmapScalingMode($dv, 'Fant')
  $dc.DrawImage($orig, (New-Object Windows.Rect 0, 0, $t, $t)); $dc.Close()
  $rtb = New-Object Windows.Media.Imaging.RenderTargetBitmap $t, $t, 96, 96, ([Windows.Media.PixelFormats]::Pbgra32); $rtb.Render($dv)
  $enc = New-Object Windows.Media.Imaging.PngBitmapEncoder; $enc.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($rtb))
  $ms = New-Object IO.MemoryStream; $enc.Save($ms); , $ms.ToArray()
}
$ico = New-Object IO.MemoryStream
$bw = New-Object IO.BinaryWriter $ico
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$tam.Count)
$off = 6 + 16 * $tam.Count
for ($i = 0; $i -lt $tam.Count; $i++) {
  $t = $tam[$i]; $b = if ($t -ge 256) { 0 } else { $t }
  $bw.Write([byte]$b); $bw.Write([byte]$b); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32); $bw.Write([UInt32]$datos[$i].Length); $bw.Write([UInt32]$off)
  $off += $datos[$i].Length
}
foreach ($d in $datos) { $bw.Write($d) }
$bw.Flush()
[IO.File]::WriteAllBytes((Join-Path $raiz 'public\favicon.ico'), $ico.ToArray())
'Íconos generados.'
