import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const configs = {
  partners: 'capacitor.config.json',
  admin: 'capacitor-admin.config.json'
};

export function syncAndroidFlavorAssets(flavor, projectRoot = root) {
  const configName = configs[flavor];
  if (!configName) {
    throw new Error(`Unknown Android flavor: ${flavor}`);
  }

  const appDir = path.join(projectRoot, 'android-partners', 'app');
  const mainAssets = path.join(appDir, 'src', 'main', 'assets');
  const configPath = path.join(projectRoot, configName);
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const webAssets = path.resolve(projectRoot, config.webDir);
  const destination = path.join(appDir, 'src', flavor, 'assets');
  const pluginConfig = path.join(mainAssets, 'capacitor.plugins.json');

  if (!existsSync(path.join(webAssets, 'index.html'))) {
    throw new Error(`Android web assets not found: ${webAssets}`);
  }
  if (!existsSync(pluginConfig)) {
    throw new Error(`Capacitor plugin config not found: ${pluginConfig}. Run the Partners Android sync first.`);
  }

  rmSync(destination, { recursive: true, force: true });
  mkdirSync(destination, { recursive: true });
  cpSync(webAssets, path.join(destination, 'public'), { recursive: true });
  copyFileSync(configPath, path.join(destination, 'capacitor.config.json'));
  copyFileSync(pluginConfig, path.join(destination, 'capacitor.plugins.json'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncAndroidFlavorAssets(process.argv[2]);
}
