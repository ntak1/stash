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

/** A book's cover: its first photo, else the remote cover URL, else nothing. */
export function CoverImg({ item, alt }: { item: { photoIds: string[]; coverUrl?: string | null }; alt: string }) {
  if (item.photoIds[0]) return <PhotoImg id={item.photoIds[0]} alt={alt} />;
  if (item.coverUrl) return <img src={item.coverUrl} alt={alt} loading="lazy" referrerPolicy="no-referrer" />;
  return null;
}

export const hasCover = (item: { photoIds: string[]; coverUrl?: string | null }) => !!(item.photoIds[0] || item.coverUrl);
