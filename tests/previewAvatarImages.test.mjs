import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import variants from '../src/preview/previewAvatarVariants.json' with { type: 'json' };
import { previewAvatarImageAttributes } from '../src/preview/previewAvatarImages.ts';

test('2048 像素头像保留原图并提供 128 像素候选', () => {
  assert.deepEqual(previewAvatarImageAttributes('/media/native-static/asset-104.png'), {
    srcSet: '/media/preview-avatars/native-static/asset-104-128.png 128w, /media/native-static/asset-104.png 2048w',
    sizes: 'auto, 100vw', width: 2048, height: 2048,
  });
});
test('真实直播头像和未登记资源沿用原图', () => {
  assert.equal(previewAvatarImageAttributes('https://i0.hdslb.com/bfs/face/example.jpg'), undefined);
  assert.equal(previewAvatarImageAttributes('/media/unknown-avatar.svg'), undefined);
  assert.equal(previewAvatarImageAttributes('/media/native-preview/asset-005.gif'), undefined);
});
test('每个候选资源存在且像素尺寸与声明一致', () => {
  for (const image of Object.values(variants)) {
    const bytes = readFileSync(new URL('../public' + image.src, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
    assert.equal(bytes.readUInt32BE(16), image.width);
    assert.equal(bytes.readUInt32BE(20), image.height);
    assert(image.width <= 128 && image.height <= 128);
    assert(image.originalWidth > image.width);
  }
});
