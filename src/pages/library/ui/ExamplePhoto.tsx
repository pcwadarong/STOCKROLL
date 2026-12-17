import { type ReactNode, useState } from 'react';

type ExamplePhotoProps = {
  /** Address of the photo, or undefined when the recipe has none. */
  src: string | undefined;
  className: string;
  /** Shown when there is no photo, and when the photo does not load. */
  children: ReactNode;
};

/**
 * A recipe's example photo inside a list or strip, where the recipe's name stands next to it. The
 * picture adds nothing a screen reader needs, so it has no description of its own.
 * @param props the photo's address, its style and what stands in for it
 */
export const ExamplePhoto = ({ src, className, children }: ExamplePhotoProps) => {
  // The address that did not load. A replaced photo has a new one, so it is tried afresh.
  const [failedSrc, setFailedSrc] = useState<string>();
  if (!src || src === failedSrc) return children;
  return (
    <img className={className} src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} />
  );
};
