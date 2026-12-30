// Package only published editor files. User-selected Minecraft/Mod files must
// never enter the distribution. Run build:html and check:html before this script.
import {readFile, writeFile, mkdir, readdir} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {buildZip} from '../web/js/zip.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const {version} = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Release requires a stable semantic version');
const output = resolve(root, process.argv[2] || `release/v${version}`);
const html = await readFile(join(root, 'dist/Patchouli-Helper.html'));
if (!html.toString().includes(`window.__VERSION__ = "${version}"`)) throw Error('Build version does not match package.json');
const files = [{path:'Patchouli-Helper.html', data:html}];
for (const path of ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  files.push({path, data:await readFile(join(root, path))});
}
for (const directory of ['docs', 'licenses']) {
  for (const entry of (await readdir(join(root, directory), {withFileTypes:true})).sort((a,b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !/\.(md|txt|png)$/i.test(entry.name)) continue;
    const path = `${directory}/${entry.name}`;
    files.push({path, data:await readFile(join(root, path))});
  }
}
const zip = await buildZip(files);
const archiveName = `Patchouli-Helper-Better-Preview-v${version}.zip`;
await mkdir(output, {recursive:true});
await writeFile(join(output, 'Patchouli-Helper.html'), html);
await writeFile(join(output, archiveName), zip);
const sha256 = value => createHash('sha256').update(value).digest('hex');
await writeFile(join(output, 'SHA256SUMS.txt'),
  `${sha256(html)}  Patchouli-Helper.html\n${sha256(zip)}  ${archiveName}\n`);
console.log(`Packaged v${version}: ${files.length} entries in ${output}`);
