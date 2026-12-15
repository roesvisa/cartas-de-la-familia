import { useState, type ImgHTMLAttributes } from 'react';
import { resolveImageUrl } from '../data/imageUrls';

type ResourceImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  thumbnailSrc?: string | null;
  fallback?: string;
  fallbackClassName?: string;
};

export function ResourceImage({
  src, thumbnailSrc, fallback = 'Imagen aún no disponible', fallbackClassName,
  decoding = 'async', onError, ...props
}: ResourceImageProps) {
  const original = resolveImageUrl(src);
  const thumbnail = resolveImageUrl(thumbnailSrc);
  const [failedThumbnail, setFailedThumbnail] = useState<string>();
  const [failedOriginal, setFailedOriginal] = useState<string>();
  const preview = thumbnail && thumbnail !== original && thumbnail !== failedThumbnail;
  const url = preview ? thumbnail : original;

  if (!url || url === failedOriginal) {
    return <span role="img" aria-label={fallback} className={fallbackClassName}
      style={fallbackClassName ? undefined : {display:'grid',placeItems:'center',width:'100%',height:'100%',minHeight:32,padding:8,textAlign:'center',color:'inherit',fontSize:12}}>
      {fallback}
    </span>;
  }
  return <img {...props} key={url} decoding={decoding} src={url} onError={event => {
    if (preview) {
      setFailedThumbnail(url);
      return;
    }
    setFailedOriginal(url);
    onError?.(event);
  }}/>;
}
