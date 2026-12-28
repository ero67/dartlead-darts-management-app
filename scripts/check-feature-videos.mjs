// Self-check: every feature video has its file, still picture and texts in both
// languages, and stays out of the offline cache. node scripts/check-feature-videos.mjs → "ok"
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VIDEO_GROUPS } from '../src/data/featureVideos.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url));
const ids = Object.values(VIDEO_GROUPS).flat();
for (const lang of ['en', 'sk']) {
  const { items, groups } = JSON.parse(read(`src/locales/${lang}.json`)).videos;
  assert.deepEqual(Object.keys(items), ids, `${lang}: texts and videos differ`);
  assert.deepEqual(Object.keys(groups), Object.keys(VIDEO_GROUPS), `${lang}: group names differ`);
  for (const id of ids) {
    assert.ok(items[id].title && items[id].desc, `${lang}/${id}: missing text`);
    assert.ok(items[id].chapters?.length && items[id].chapters.every(({ steps }) => steps.length > 0), `${lang}/${id}: missing steps`);
    assert.equal(read(`public/videos/${lang}/${id}.mp4`).toString('latin1', 4, 8), 'ftyp', `${lang}/${id}.mp4 is not an mp4`);
    assert.equal(read(`public/videos/${lang}/${id}.webp`).toString('latin1', 8, 12), 'WEBP', `${lang}/${id}.webp is not a webp`);
  }
}
assert.match(read('vite.config.js').toString(), /globIgnores: \[.*'videos\/\*\*'.*\]/, 'videos would be downloaded by every installed app');
console.log('ok');
