import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { recipePhotoUrl, removeRecipePhoto, uploadRecipePhoto } from './recipe-photo';

// The canvas and the network are browser boundaries. What these tests pin down is which bytes
// leave the device; the server's side is covered by worker/api.test.ts.
const resizeImage = vi.hoisted(() =>
  vi.fn<(file: Blob, options?: { quality?: number }) => Promise<Blob>>(),
);
vi.mock('@/shared/lib/resize-image', () => ({ resizeImage }));

const ORIGINAL = new Blob(['original with exif'], { type: 'image/jpeg' });
const RESIZED = new Blob(['resized'], { type: 'image/jpeg' });
const TOO_LARGE = new Blob([new Uint8Array(1024 * 1024 + 1)], { type: 'image/jpeg' });

const request = vi.fn<typeof fetch>();

beforeEach(() => {
  resizeImage.mockReset().mockResolvedValue(RESIZED);
  request.mockReset().mockImplementation(async () => Response.json({ photoPath: 'recipe-1/v1' }));
  vi.stubGlobal('fetch', request);
});
afterEach(() => vi.unstubAllGlobals());

describe('uploadRecipePhoto', () => {
  it('when a file is picked, it must send the resized copy and never the original', async () => {
    await expect(uploadRecipePhoto('recipe-1', ORIGINAL)).resolves.toBe('recipe-1/v1');

    expect(resizeImage).toHaveBeenCalledWith(ORIGINAL);
    expect(request).toHaveBeenCalledOnce();
    const [url, init] = request.mock.calls[0]!;
    expect(url).toBe('/api/recipe-photos/recipe-1');
    expect(init).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/jpeg' } });
    expect(init!.body).toBe(RESIZED);
  });

  it('when the resized photo is above the limit, it must retry once at a lower quality', async () => {
    resizeImage.mockResolvedValueOnce(TOO_LARGE);

    await uploadRecipePhoto('recipe-1', ORIGINAL);
    expect(resizeImage).toHaveBeenLastCalledWith(ORIGINAL, { quality: 0.6 });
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
  it('when the recipe has no photo, it must make no request', async () => {
    await removeRecipePhoto({ id: 'recipe-1', photoPath: null });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('recipePhotoUrl', () => {
  it('when a recipe has no photo, it must give no address', () => {
    expect(recipePhotoUrl(null)).toBeUndefined();
    expect(recipePhotoUrl('recipe-1/v1')).toBe('/api/recipe-photos/recipe-1/v1');
  });
});
