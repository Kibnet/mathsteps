const assert = require('assert');

const applicableTransforms = require('../lib/applicableTransforms');
const print = require('../lib/util/print');

describe('applicableTransforms', () => {
  it('lists collect like terms for a selected sum', () => {
    const transforms = applicableTransforms.listApplicableTransforms(
      '2x + 3x',
      [],
      {dedupe: 'byNewNode'}
    );

    const ids = transforms.map(transform => transform.changeType);
    assert.ok(ids.indexOf('ADD_POLYNOMIAL_TERMS') !== -1);
  });

  it('limits transforms to the selected subtree', () => {
    const transforms = applicableTransforms.listApplicableTransforms(
      '2*(x+1)',
      ['args', 1, 'content'],
      {dedupe: 'byNewNode'}
    );

    assert.equal(transforms.length, 0);
  });

  it('applyTransform matches preview output', () => {
    const transforms = applicableTransforms.listApplicableTransforms(
      '2x + 3x',
      [],
      {dedupe: 'byNewNode'}
    );

    const collect = transforms[0];
    const applied = applicableTransforms.applyTransform(
      '2x + 3x',
      [],
      collect.id,
      {dedupe: 'byNewNode'}
    );

    assert.equal(
      print.ascii(applied.newNode),
      print.ascii(collect.preview.newNode)
    );
  });
});
