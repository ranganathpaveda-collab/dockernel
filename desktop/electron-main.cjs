const path = require('node:path');

async function bootDesktop() {
  const { app, BrowserWindow, dialog } = require('electron');
  const { createStudioServer } = await import(path.resolve(__dirname, '../src/server.mjs'));

  let mainWindow;
  let studioServer;

  app.whenReady().then(async () => {
    const picked = await dialog.showOpenDialog({
      title: 'Select Local Project Folder for DocKernel',
      properties: ['openDirectory'],
    });
    const rootDir = picked.canceled || !picked.filePaths.length ? process.cwd() : picked.filePaths[0];

    studioServer = createStudioServer(rootDir);
    await new Promise((resolve) => studioServer.listen(0, '127.0.0.1', resolve));
    const port = studioServer.address().port;

    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      title: 'DocKernel — Local Documentation Studio',
    });
    await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  });

  app.on('window-all-closed', () => {
    if (studioServer) studioServer.close();
    if (process.platform !== 'darwin') app.quit();
  });
}

bootDesktop().catch((err) => {
  console.error(err);
  process.exit(1);
});
