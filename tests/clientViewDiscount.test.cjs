const test = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

for (const entry of [
  'src/pages/estimates/components/estimateDashboard/clientViewTab/components/ClientViewDocPreview.tsx',
  'src/mobile/client/views/MobileEstimateDoc.tsx',
]) test(entry + ' shows saved dates and discounts without exposing hidden pricing', async () => {
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, platform: 'node', format: 'cjs',
    external: ['react', 'react-dom'], define: { 'import.meta.env': '{}' },
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, require);
  const render = (fields = {}, settings = {}) => renderToStaticMarkup(React.createElement(
    mod.exports.ClientViewDocPreview || mod.exports.default, {
      estimate: { lineItems: [], createdDate: '2026-03-02', validUntil: '2026-03-30',
        subtotal: 200, discount: 15, discountType: 'percentage', total: 170, ...fields },
      settings: { displayMode: 'list', showSubtotal: true, showTotal: true, ...settings }, groups: [],
    }));
  assert.match(render(), /Discount \(15%\).*?-\$30\.00/);
  assert.match(render(), /3\/2\/2026.*Valid until Mar 30, 2026/);
  const invoice = render({ estimateState: 'invoice', discountType: 'fixed', total: 185 });
  assert.match(invoice, /Discount.*?-\$15\.00/);
  assert.doesNotMatch(invoice, /Valid until/);
  const hidden = render({ subtotal: 0, discount: 0, discountAmount: 30 }, { showSubtotal: false });
  assert.match(hidden, /Discount.*?-\$30\.00/);
  assert.doesNotMatch(hidden, /Subtotal|15%/);
  assert.doesNotMatch(render({}, { showSubtotal: false, showTotal: false }), /Discount/);
});
