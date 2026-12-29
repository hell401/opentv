import assert from 'node:assert/strict';
import test from 'node:test';
import { generationResults } from '../server/providers/compatible-image.ts';

test('image task receipts warn before retrying without exposing task identifiers', async () => {
  await assert.rejects(generationResults(Response.json({ data: [{ task_id: 'private-job' }] })), (err: Error) => {
    assert.match(err.message, /asynchronous image task.*before retrying/);
    assert.doesNotMatch(err.message, /private-job/);
    return true;
  });
});

test('empty and malformed image results retain the original error', async () => {
  for (const data of [[], [null], [{ task_id: ' ' }], [{ task_id: 3 }]]) {
    await assert.rejects(generationResults(Response.json({ data })), /returned no images/);
  }
});

test('images take precedence over receipts', async () => {
  const data = [{ task_id: 'one' }, { task_id: 'two', b64_json: 'AQID' }];
  const images = await generationResults(Response.json({ data }));
  assert.deepEqual(images.map((item) => [...item.buffer]), [[1, 2, 3]]);
});
