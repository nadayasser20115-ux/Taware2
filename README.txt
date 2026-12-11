Run order (first time only):
1) cd emergency-backend ; npm install      (and create .env from .env.example, or keep your existing .env)
2) cd ../tawari-frontend ; npm install
3) cd .. ; Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass ; .\start-all.ps1
Backend: http://localhost:3000   Frontend: http://localhost:5173
Images: if src\assets is missing pictures run .\download-assets.ps1 and .\download-services-assets.ps1 inside tawari-frontend.
