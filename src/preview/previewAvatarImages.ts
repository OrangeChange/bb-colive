import variants from './previewAvatarVariants.json' with { type: 'json' };

export function previewAvatarImageAttributes(source: string) {
  const image = (variants as Record<string, { src: string; width: number; originalWidth: number; originalHeight: number }>)[source];
  if (!image) return undefined;
  return {
    srcSet: `${image.src} ${image.width}w, ${source} ${image.originalWidth}w`,
    sizes: 'auto, 100vw',
    width: image.originalWidth,
    height: image.originalHeight,
  };
}
