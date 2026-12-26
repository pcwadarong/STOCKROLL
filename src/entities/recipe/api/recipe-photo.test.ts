import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  moveRecipePhotos,
  recipeCoverUrl,
  recipePhotoUrl,
  removeRecipePhoto,
  uploadRecipePhoto,
} from './recipe-photo';

// The canvas and the network are browser boundaries. What these tests pin down is which bytes
// leave the device; the server's side is covered by worker/api.test.ts.
const resizeImage = vi.hoisted(() =>
  vi.fn<(file: Blob, options?: { maxLongEdge?: number; quality?: number }) => Promise<Blob>>(),
);
vi.mock('@/shared/lib/resize-image', () => ({ resizeImage }));

const ORIGINAL = new Blob(['original with exif'], { type: 'image/jpeg' });
const RESIZED = new Blob(['resized'], { type: 'image/jpeg' });
const TOO_LARGE = new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/jpeg' });

const request = vi.fn<typeof fetch>();

beforeEach(() => {
  resizeImage.mockReset().mockResolvedValue(RESIZED);
  request
    .mockReset()
    .mockImplementation(async () => Response.json({ photoPaths: ['recipe-1/v1'] }));
  vi.stubGlobal('fetch', request);
});
afterEach(() => vi.unstubAllGlobals());

describe('uploadRecipePhoto', () => {
  it('when a file is picked, it must send the resized copy and never the original', async () => {
    await expect(uploadRecipePhoto('recipe-1', ORIGINAL)).resolves.toEqual(['recipe-1/v1']);

    expect(resizeImage).toHaveBeenCalledWith(ORIGINAL, { maxLongEdge: 2048 });
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/recipe-photos/recipe-1');
    expect(init).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/jpeg' } });
    expect(init!.body).toBe(RESIZED);
  });

  it('when the resized photo is above the limit, it must retry once at a lower quality', async () => {
    resizeImage.mockResolvedValueOnce(TOO_LARGE);

    await uploadRecipePhoto('recipe-1', ORIGINAL);
    expect(resizeImage).toHaveBeenLastCalledWith(ORIGINAL, { maxLongEdge: 2048, quality: 0.6 });
    expect(request.mock.calls[0]![1]!.body).toBe(RESIZED);
  });

  it('when the photo stays above the limit, it must reject without sending anything', async () => {
    resizeImage.mockResolvedValue(TOO_LARGE);

    await expect(uploadRecipePhoto('recipe-1', ORIGINAL)).rejects.toThrow('too large');
    expect(request).not.toHaveBeenCalled();
  });

  it('when the server refuses the photo, it must reject with the reason it gave', async () => {
    request.mockResolvedValue(Response.json({ error: 'Sign in first' }, { status: 401 }));

    await expect(uploadRecipePhoto('recipe-1', ORIGINAL)).rejects.toThrow('Sign in first');
  });
});

describe('removeRecipePhoto', () => {
  it('when a photo is removed, it must name that one photo and nothing else', async () => {
    await expect(removeRecipePhoto('recipe 1/v1')).resolves.toEqual(['recipe-1/v1']);
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/recipe-photos/recipe%201/v1');
    expect(init).toMatchObject({ method: 'DELETE' });
  });
});

describe('moveRecipePhotos', () => {
  it('when photos are moved, it must send the whole new order', async () => {
    await moveRecipePhotos('recipe-1', ['recipe-1/v2', 'recipe-1/v1']);
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/recipe-photos/recipe-1');
    expect(init).toMatchObject({ method: 'PATCH' });
    expect(JSON.parse(String(init!.body))).toEqual({ photoPaths: ['recipe-1/v2', 'recipe-1/v1'] });
  });
});

describe('recipePhotoUrl', () => {
  it('when a recipe has no photo, it must give no address', () => {
    expect(recipePhotoUrl(null)).toBeUndefined();
    expect(recipePhotoUrl('recipe-1/v1')).toBe('/api/recipe-photos/recipe-1/v1');
  });

  it('when a recipe has several photos, its cover must be the first', () => {
    expect(recipeCoverUrl({ photoPaths: ['r/a', 'r/b'] })).toBe('/api/recipe-photos/r/a');
    expect(recipeCoverUrl({ photoPaths: [] })).toBeUndefined();
    expect(recipeCoverUrl({})).toBeUndefined();
  });
});
