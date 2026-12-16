# DocKernel Desktop Installers (`.exe`, `.dmg`, `.AppImage`)

Built with `electron-builder` from `desktop/package.json`.

## Build Installers
```bash
cd desktop
npm install electron electron-builder --save-dev
npm run dist:win    # Windows NSIS (.exe)
npm run dist:mac    # macOS DMG (.dmg)
npm run dist:linux  # Linux AppImage
```

## Optional Code Signing
- **Windows:** Set `CSC_LINK` (path/base64 `.pfx`) and `CSC_KEY_PASSWORD` before running `npm run dist:win`.
- **macOS:** Set `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, and `APPLE_APP_SPECIFIC_PASSWORD` before running `npm run dist:mac`.
