import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';

export function usePhotoUrl(photoId: string | undefined): string | undefined {
  const photo = useLiveQuery(() => (photoId ? db.photos.get(photoId) : undefined), [photoId]);
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!photo) {
      setUrl(undefined);
      return;
    }
    const u = URL.createObjectURL(photo.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  return url;
}

export function PhotoImg({ id, alt, className }: { id?: string; alt: string; className?: string }) {
  const url = usePhotoUrl(id);
  if (!url) return null;
  return <img src={url} alt={alt} className={className} loading="lazy" />;
}
