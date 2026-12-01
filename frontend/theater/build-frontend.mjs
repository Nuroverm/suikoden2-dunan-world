import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readUtf8(relPath) {
  return fs.readFileSync(path.join(__dirname, relPath), 'utf8').replace(/\r\n/g, '\n');
}

/**
 * 组装可嵌入 SillyTavern 正则替换的「小剧场 × Galgame Live2D」前端 HTML（自动包裹 ```html ... ```）
 * 其他角色卡可直接传入自定义 adapterPath / cssPath / htmlPath / presetCharacters 实现一键换肤或重写前端。
 *
 * @param {object} options
 * @param {string} [options.adapterPath] - 适配器文件路径（默认 adapters/generic-adapter.js）
 * @param {string} [options.cssPath] - 自定义样式文件路径（默认 ui/theater-galgame.css）
 * @param {string} [options.htmlPath] - 自定义页面骨架路径（默认 ui/theater-galgame.html）
 * @param {string} [options.enginePath] - 核心引擎路径（默认 core/theater-engine.js）
 * @param {Record<string, object>} [options.presetCharacters] - 可选预置角色资源（头像/立绘/Live2D URL）
 * @returns {string} 带 ```html 代码块包裹、可直接写入 regex_scripts[].replaceString 的完整前端产物
 */
export function buildTheaterHtmlDoc(options = {}) {
  const adapterCode = options.adapterPath
    ? fs.readFileSync(options.adapterPath, 'utf8').replace(/\r\n/g, '\n')
    : readUtf8('adapters/generic-adapter.js');

  const cssCode = options.cssPath
    ? fs.readFileSync(options.cssPath, 'utf8').replace(/\r\n/g, '\n')
    : readUtf8('ui/theater-galgame.css');

  const htmlShell = options.htmlPath
    ? fs.readFileSync(options.htmlPath, 'utf8').replace(/\r\n/g, '\n')
    : readUtf8('ui/theater-galgame.html');

  const engineCode = options.enginePath
    ? fs.readFileSync(options.enginePath, 'utf8').replace(/\r\n/g, '\n')
    : readUtf8('core/theater-engine.js');

  let presetInjection = '';
  if (options.presetCharacters && Object.keys(options.presetCharacters).length > 0) {
    presetInjection +=
      '\n(function(){ if (window.__THEATER_ADAPTER__) { window.__THEATER_ADAPTER__.presetCharacters = ' +
      JSON.stringify(options.presetCharacters) +
      '; } })();\n';
  }
  if (typeof options.assetBaseUrl === 'string' && options.assetBaseUrl.trim()) {
    presetInjection +=
      '\n(function(){ if (window.__THEATER_ADAPTER__) { window.__THEATER_ADAPTER__.defaultAssetBaseUrl = ' +
      JSON.stringify(options.assetBaseUrl.trim().replace(/\/+$/, '')) +
      '; } })();\n';
  }

  let embeddedInjection = '';
  // remoteAssets: 跳过 data URI 内嵌注入，改由适配器 defaultAssetBaseUrl + 相对路径从云端加载
  if (options.remoteAssets !== true) {
    const embedPath = path.join(__dirname, 'embedded-media.json');
    if (fs.existsSync(embedPath)) {
      const emb = JSON.parse(fs.readFileSync(embedPath, 'utf8'));
      embeddedInjection =
        '\nwindow.__WS_EMBEDDED_AVATARS__=' + JSON.stringify(emb.avatars || {}) + ';\n' +
        'window.__WS_EMBEDDED_SPRITES__=' + JSON.stringify(emb.sprites || {}) + ';\n' +
        'window.__WS_EMBEDDED_BGS__=' + JSON.stringify(emb.bgs || {}) + ';\n' +
        'window.__WS_EMBEDDED_VIDEOS__=' + JSON.stringify(emb.videos || {}) + ';\n';
    }
  }
  const combinedScript = embeddedInjection + adapterCode + presetInjection + '\n' + engineCode;

  // 硬护栏 1：确保 <script> 内绝对不包含会被 String.prototype.replace 误解析的 $ 占位符
  if (/\$(?:[$&`'\d<])/.test(combinedScript)) {
    throw new Error('前端 <script> 内部严禁包含正则替换占位符 ($1/$2/$&/$\'/$`)');
  }
  // 硬护栏 2：确保 <script> 内绝对不包含会提前闭合 HTML 标签的字面量 </script
  if (new RegExp('<' + '/script', 'i').test(combinedScript)) {
    throw new Error('前端 <script> 内部严禁出现字面量结束脚本标签，请使用字符串拼接');
  }

  // 硬护栏 3：编译期校验组合后的内联 JS 语法合法性
  new vm.Script(combinedScript, { filename: 'theater_frontend_bundle.js' });

  return htmlShell
    .replace('/*__THEATER_CSS__*/', () => cssCode)
    .replace('/*__THEATER_SCRIPT__*/', () => combinedScript)
    .trim();
}

export function buildTheaterRegexHtml(options = {}) {
  return '```html\n' + buildTheaterHtmlDoc(options) + '\n```';
}

export function readStreamingTemplateHtml() {
  return readUtf8('core/streaming-template.html');
}
