// Builds dist/index.html from the source files. Usage: node tools/build.js  (run from src/)
const fs = require('fs'), path = require('path');
const src = path.resolve(__dirname, '..');
const order = ['core.js', 'art.js', 'seals.js', 'settings.js', 'rules.js', 'levels.js', 'daily.js', 'stationery.js', 'letters.js',
  'audio.js', 'share.js', 'render.js', 'meta.js', 'ui.js', 'letters-ui.js', 'log.js', 'main.js'];
const cssFiles = ['styles.css', 'letters.css'];
const read = f => fs.existsSync(path.join(src, f)) ? fs.readFileSync(path.join(src, f), 'utf8') : (console.warn('missing ' + f), '');
const css = cssFiles.map(read).join('\n');
const manifest = fs.existsSync(path.join(src, 'art', 'manifest.json')) ? fs.readFileSync(path.join(src, 'art', 'manifest.json'), 'utf8') : '{}';
const js = '/* ---- art manifest ---- */\nglobalThis.SS = globalThis.SS || {}; SS.ART_MANIFEST = ' + JSON.stringify(JSON.parse(manifest)) + ';\n' + order.map(f => '/* ---- ' + f + ' ---- */\n' + read(f)).join('\n');
if (js.includes('</script')) throw new Error('a source file contains </script');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#0B1D4D">
<meta property="og:title" content="You've got mail">
<meta property="og:description" content="Break the seal to read it.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=Caveat:wght@500;700&display=swap">
<title>Thistle Post</title>
<meta name="claude:search" content="Thistle Post is a letter-sorting puzzle game for phones. Thistle, a Highland cow postie, delivers mail across tidal isles: tap envelopes off a heaped sorting table into a 7-slot satchel, and three matching wax seals tie into a bundle. Deliveries restore the island, and you can write decorated letters to friends with sealing wax, seals and stamps. Similar to triple match tile games.">
<style>
${css}
</style>
</head>
<body>
<canvas id="scene" aria-label="Thistle Post game scene"></canvas>
<div id="ui"></div>
<script>
${js}
</script>
</body>
</html>
`;
fs.mkdirSync(path.join(src, 'dist'), { recursive: true });
fs.writeFileSync(path.join(src, 'dist', 'index.html'), html);
// copy the art pack beside the page
const artSrc = path.join(src, 'art'), artDst = path.join(src, 'dist', 'art');
if (fs.existsSync(artSrc)) { fs.mkdirSync(artDst, { recursive: true }); for (const f of fs.readdirSync(artSrc)) if (f !== 'manifest.json') fs.copyFileSync(path.join(artSrc, f), path.join(artDst, f)); }
const gz = require('zlib').gzipSync(html).length;
console.log('dist/index.html', html.length, 'bytes,', gz, 'gzipped');
