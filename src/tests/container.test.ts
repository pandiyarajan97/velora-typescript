import assert from 'node:assert/strict';
import test from 'node:test';
import { Container, Str } from '../framework/index.js';

test('Container: bind, singleton, scoped AsyncLocalStorage, contextual, tag, extend & circular detection', () => {
  const c = new Container();

  c.bind('rand', () => Str.uuid());
  assert.notEqual(c.make('rand'), c.make('rand'));

  c.singleton('ver', () => '1.0');
  c.extend<string>('ver', (v) => `${v}-ts`);
  assert.equal(c.make<string>('ver'), '1.0-ts');
  assert.equal(c.make('ver'), c.make('ver'));

  c.scoped('trace', () => Str.uuid());
  const firstRun = c.runInScope(() => {
    const a = c.make<string>('trace');
    const b = c.make<string>('trace');
    assert.equal(a, b);
    return a;
  });
  const secondRun = c.runInScope(() => c.make<string>('trace'));
  assert.notEqual(firstRun, secondRun);

  c.when('Reports').needs('disk').give(() => 's3');
  c.when('Backups').needs('disk').give(() => 'local');
  assert.equal(c.makeFor('Reports', 'disk'), 's3');
  assert.equal(c.makeFor('Backups', 'disk'), 'local');

  c.tag(['ver', 'rand'], 'core');
  assert.equal(c.tagged('core').length, 2);

  c.bind('a', (ctr) => ctr.make('b'));
  c.bind('b', (ctr) => ctr.make('a'));
  assert.throws(() => c.make('a'), /Circular dependency/);
});
