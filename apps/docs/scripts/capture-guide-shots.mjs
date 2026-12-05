import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const base = new URL(process.env.GUIDE_BASE_URL ?? 'http://localhost:3000');
const shots = JSON.parse(await readFile(new URL('guide-shots.json', import.meta.url), 'utf8'));
const output = new URL('../public/guide/', import.meta.url);
const requested = process.argv.slice(2);
for (const name of requested) {
  if (!shots.some((shot) => shot.name === name)) throw new Error(`Unknown screenshot: ${name}`);
}
await mkdir(output, { recursive: true });

const browser = await chromium.launch();
try {
  for (const { name, route, ready, mobile } of shots) {
    if (requested.length && !requested.includes(name)) continue;
    for (const width of mobile ? [1440, 390] : [1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: 'light',
        locale: 'id-ID',
        timezoneId: 'Asia/Jakarta',
      });
      try {
        const response = await page.goto(new URL(route, base).href);
        if (!response?.ok()) throw new Error(`${route}: HTTP ${response?.status()}`);
        await page.getByRole('heading', { name: ready, exact: true }).waitFor();
        const screenshot = await page.screenshot({ animations: 'disabled', scale: 'css' });
        const filename = `${name}${width === 390 ? '-mobile' : ''}.webp`;
        await sharp(screenshot).webp({ quality: 85 }).toFile(fileURLToPath(new URL(filename, output)));
        console.log(`${route} → ${filename} (${width}×900)`);
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
