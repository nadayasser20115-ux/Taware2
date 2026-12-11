$dest = "src\assets"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$files = @{
  "services-medical.png"     = "https://www.figma.com/api/mcp/asset/f42567a0-d35c-4111-9754-49751328839d.png"
  "services-gas.png"         = "https://www.figma.com/api/mcp/asset/10be8e06-964c-4658-9dcf-62d608d18918.png"
  "services-electricity.png" = "https://www.figma.com/api/mcp/asset/1429c1bb-5edd-402b-bf8c-6dcb6a43d80c.png"
  "services-water.png"       = "https://www.figma.com/api/mcp/asset/bd367752-86d2-4dd7-a948-b0b707d9ef76.png"
  "services-police.png"      = "https://www.figma.com/api/mcp/asset/30664064-175c-4b77-94b0-944f49100c68.png"
  "services-traffic.png"     = "https://www.figma.com/api/mcp/asset/ad2171c2-1898-4e23-85b8-c3646836d2b8.png"
  "services-fire.png"        = "https://www.figma.com/api/mcp/asset/e1e7ff9d-1edc-4a32-b27c-2604fa329362.png"
  "services-council.png"     = "https://www.figma.com/api/mcp/asset/ded47db0-e753-46dc-890a-60914ba5bf7e.png"
  "services-check.svg"       = "https://www.figma.com/api/mcp/asset/4623b51d-b2fb-4610-8212-ca9f2131707e.svg"
}
foreach ($name in $files.Keys) {
  try {
    Invoke-WebRequest -Uri $files[$name] -OutFile (Join-Path $dest $name) -UseBasicParsing
    Write-Host "OK   $name" -ForegroundColor Green
  } catch {
    Write-Host "FAIL $name  $($_.Exception.Message)" -ForegroundColor Red
  }
}
