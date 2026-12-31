const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const native = read('shared/ui/mobileNavigationTheme.ts');
const web = read('frontend/src/app/globals.css');
const app = read('mobile/App.tsx');
const token = name => {
  const match = native.match(new RegExp('\\b' + name + ':\\s*"([#a-fA-F0-9]+)"'));
  assert.ok(match, 'Missing native token ' + name);
  return match[1];
};
const luminance = hex => {
  const rgb = hex.slice(1).match(/../g).map(v => parseInt(v, 16) / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
};
const contrast = (a, b) => {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
};
for (const [nativeName, webName] of Object.entries({
  page: 'page-bg', surface: 'surface', inset: 'card-inset',
  surfaceBorder: 'surface-border', mutedInk: 'slate', accentInk: 'accent-ink',
})) {
  const match = web.match(new RegExp('--' + webName + ':\\s*(#[a-fA-F0-9]{6})'));
  assert.ok(match, 'Missing web token ' + webName);
  assert.equal(token(nativeName).toLowerCase(), match[1].toLowerCase(), 'Token mismatch: ' + webName);
}
for (const foreground of ['ink', 'mutedInk', 'accentInk']) {
  for (const background of ['page', 'surface', 'inset']) {
    assert.ok(contrast(token(foreground), token(background)) >= 4.5,
      'Insufficient contrast: ' + foreground + ' on ' + background);
  }
}
assert.ok(contrast(token('navy'), token('orange')) >= 4.5);
assert.ok(app.includes('MOBILE_NAV_THEME.surface'), 'Native surfaces must use shared tokens');
console.log('Web/native theme tokens and text contrast passed.');
