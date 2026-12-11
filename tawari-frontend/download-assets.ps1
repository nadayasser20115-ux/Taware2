# بينزّل الصور والأيقونات من Figma جوه src\assets
# شغّله من فولدر tawari-frontend:  .\download-assets.ps1
$ProgressPreference = 'SilentlyContinue'
New-Item -ItemType Directory -Force src\assets | Out-Null
$base = "https://www.figma.com/api/mcp/asset/"
$files = [ordered]@{
  "hero.png"            = "2d039b76-0083-4588-bb62-7db1d3f36a4d.png"
  "logo.png"            = "91b76a96-5b2c-4c4f-9b33-c2fd6183f1aa.png"
  "icon-user.svg"       = "b0458a8b-05d2-4563-9057-613448222157.svg"
  "icon-siren.svg"      = "d3b80333-2d69-4430-bd51-cfa70d984556.svg"
  "icon-pin.svg"        = "e6c064ee-d731-4585-8379-1a1ce4df695f.svg"
  "feature-track.svg"   = "90b9ff62-fe54-42ac-953f-c46bf4cc1874.svg"
  "feature-route.svg"   = "694d1465-1a4d-44c4-8383-7233398d4dbb.svg"
  "feature-location.svg"= "e4bdeac5-d266-4c33-9bd0-25ce5ff8d0c4.svg"
  "feature-fast.svg"    = "56df322f-4694-4156-852a-c93959c54722.svg"
  "step-1.svg"          = "b40277dd-9936-490d-b8d2-44c519f0c50d.svg"
  "step-2.svg"          = "463f5b40-c06a-4ea0-a7f4-6387c88e090b.svg"
  "step-3.svg"          = "e3b3cdfc-4261-4643-b297-dc799d31c371.svg"
  "step-4.svg"          = "9c99dfa4-bd5e-4265-b424-08ef1a04490b.svg"
  "about-shield.svg"    = "d4b0d8e1-7832-4238-a231-062d6fb117fe.svg"
}
foreach ($name in $files.Keys) {
  try {
    Invoke-WebRequest -Uri ($base + $files[$name]) -OutFile ("src\assets\" + $name)
    Write-Host "OK   $name"
  } catch {
    Write-Host "FAIL $name  ->  $($_.Exception.Message)" -ForegroundColor Red
  }
}
