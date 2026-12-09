import { mkdir, readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';

const base = new URL(process.env.GUIDE_BASE_URL ?? 'http://localhost:3000');
const dir = new URL('./', import.meta.url);
const files = (await readdir(dir)).filter((name) => name.startsWith('guide-shots') && name.endsWith('.json'));
const listed = [];
for (const file of files) {
  const folder = file === 'guide-shots.json' ? '' : `${file.slice('guide-shots.'.length, -'.json'.length)}/`;
  for (const shot of JSON.parse(await readFile(new URL(file, dir), 'utf8'))) {
    listed.push({ ...shot, folder });
  }
}
const requested = process.argv.slice(2);
const shots = requested.length
  ? [...new Map(listed.filter((shot) => requested.includes(shot.name)).map((shot) => [shot.name, shot])).values()]
  : JSON.parse(await readFile(new URL('guide-shots.json', import.meta.url), 'utf8')).map((shot) => ({ ...shot, folder: '' }));
const output = new URL('../public/guide/', import.meta.url);
for (const name of requested) {
  if (!shots.some((shot) => shot.name === name)) throw new Error(`Unknown screenshot: ${name}`);
}
await mkdir(output, { recursive: true });

const browser = await chromium.launch();
try {
  for (const { name, route, ready, mobile, folder = '' } of shots) {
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
        const filename = `${folder}${name}${width === 390 ? '-mobile' : ''}.webp`;
        await mkdir(new URL(folder, output), { recursive: true });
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
