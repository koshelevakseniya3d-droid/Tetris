// Собирает игру в один самодостаточный index.html (шрифты, стили и код внутри).
// Запуск: node web/build.js  →  android/assets/index.html
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const src = path.join(__dirname, 'src');
const fontsDir = path.join(__dirname, 'fonts');
const version = (fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim().split(/\s+/)[0]) || '1.0';

const RANGES = {
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
};
function face(family, file, weights, subset) {
  const b64 = fs.readFileSync(path.join(fontsDir, file)).toString('base64');
  return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weights};font-display:block;` +
    `src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${RANGES[subset]}}`;
}
const fonts = [
  face('Unbounded', 'unbounded-cyrillic-wght-normal.woff2', '200 900', 'cyrillic'),
  face('Unbounded', 'unbounded-latin-wght-normal.woff2', '200 900', 'latin'),
  face('Onest', 'onest-cyrillic-wght-normal.woff2', '100 900', 'cyrillic'),
  face('Onest', 'onest-latin-wght-normal.woff2', '100 900', 'latin')
].join('\n');

const css = fs.readFileSync(path.join(src, 'style.css'), 'utf8');
const js = ['core.js', 'render.js', 'audio.js', 'input.js', 'main.js']
  .map(f => '// ---- ' + f + ' ----\n' + fs.readFileSync(path.join(src, f), 'utf8'))
  .join('\n')
  .replace('/*__VERSION__*/', version);
if (/<\/script/i.test(js)) throw new Error('в коде встретился </script>');

let html = fs.readFileSync(path.join(src, 'index.template.html'), 'utf8');
html = html.replace('/*__FONTS__*/', () => fonts).replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);

const out = path.join(root, 'android', 'assets');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('index.html: ' + (html.length / 1024).toFixed(0) + ' КБ, версия ' + version);
