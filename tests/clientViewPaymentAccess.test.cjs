const { test } = require('node:test');
const assert = require('node:assert/strict');
const { build } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

test('public links and signed-in portals use the same payment eligibility and visibility', async () => {
  const bundle = await build({
    entryPoints: ['src/pages/estimates/components/estimateDashboard/paymentsTab/PaymentsTab.tsx'],
    loader: { '.css': 'empty' }, bundle: true, write: false, platform: 'node', format: 'cjs',
    external: ['react', 'react-dom'], define: { 'import.meta.env': '{}' },
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(mod, mod.exports, require);
  for (const props of [{ publicReadOnly: true, publicToken: 'sample' }, { clientUser: {} }]) {
    const render = fields => renderToStaticMarkup(React.createElement(mod.exports.default, {
      ...props, estimate: { id: '7', total: 123, estimateState: 'invoice', ...fields }, onUpdate() {},
    }));
    assert.equal(render({ clientViewSettings: { showPaymentsTab: false } }), '');
    assert.match(render({ estimateState: 'estimate' }), /after approval/);
    assert.match(render({ estimateState: 'estimate', clientState: 'accepted' }), /123\.00/);
    assert.match(render({}), /123\.00/);
    for (const clientViewSettings of [{ showTotal: false }, { showEstimateTab: false }]) {
      const html = render({ total: 0, clientViewSettings });
      assert.match(html, /Contact your contractor/);
      assert.doesNotMatch(html, /No payment required|\$0/);
    }
  }
});
