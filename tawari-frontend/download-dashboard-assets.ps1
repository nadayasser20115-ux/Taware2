$dest = "src\assets"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$files = @{
  "dash-trend.svg"         = "https://www.figma.com/api/mcp/asset/bf483959-94b8-4d4e-8a99-5731f0b60c02.svg"
  "dash-calendar.svg"      = "https://www.figma.com/api/mcp/asset/a2210221-a717-4d67-9d90-0979680357cb.svg"
  "dash-down.svg"          = "https://www.figma.com/api/mcp/asset/f33dc947-70f6-4468-b388-2bb469589a25.svg"
  "dash-badge-rating.svg"  = "https://www.figma.com/api/mcp/asset/db7189cf-75b7-4d9e-b775-90f4456e1812.svg"
  "dash-badge-resolved.svg"= "https://www.figma.com/api/mcp/asset/d3ca6fea-f70c-4d2c-adea-7422126f6b72.svg"
  "dash-badge-progress.svg"= "https://www.figma.com/api/mcp/asset/625613e9-7e50-4208-b83c-e73b304f142d.svg"
  "dash-badge-new.svg"     = "https://www.figma.com/api/mcp/asset/00b5b52a-2e23-4a2b-8e57-8188a653965b.svg"
  "dash-category-icon.svg" = "https://www.figma.com/api/mcp/asset/6feca111-d40f-4a74-a772-7eb9442bfd0a.svg"
  "dash-map-icon.svg"      = "https://www.figma.com/api/mcp/asset/5f7f3efb-f8d4-482a-9f70-15dffd50196a.svg"
  "dash-map-green.svg"     = "https://www.figma.com/api/mcp/asset/8bff748b-61dc-46c6-8f8d-10c87b0b8ac7.svg"
  "dash-map-streets.svg"   = "https://www.figma.com/api/mcp/asset/5fabddce-9274-4307-b672-5fa5b7457483.svg"
  "dash-map-density.svg"   = "https://www.figma.com/api/mcp/asset/86cf90ff-8c76-49ef-a2ba-ca9eb0543319.svg"
  "dash-map-pin.svg"       = "https://www.figma.com/api/mcp/asset/27c3d1d6-d2d5-4947-a405-f6862d1f87cb.svg"
  "dash-list-icon.svg"     = "https://www.figma.com/api/mcp/asset/499b8beb-cc0f-4e71-bbee-e00baca6b5e8.svg"
  "dash-open.svg"          = "https://www.figma.com/api/mcp/asset/95d5d6ba-8ae5-430a-9191-a26e704b1afe.svg"
}
foreach ($name in $files.Keys) {
  try {
    Invoke-WebRequest -Uri $files[$name] -OutFile (Join-Path $dest $name) -UseBasicParsing
    Write-Host "OK   $name" -ForegroundColor Green
  } catch {
    Write-Host "FAIL $name  $($_.Exception.Message)" -ForegroundColor Red
  }
}
