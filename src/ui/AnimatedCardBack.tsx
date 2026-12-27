import { useEffect, useRef, useState } from 'react';
import { resolveImageUrl } from '../data/imageUrls';
import { ResourceImage } from './ResourceImage';

/** Videos load only on the enlarged reverse; hidden/offscreen tabs never keep playing. */
export function AnimatedCardBack({ src, poster, active, compact, title }: {
  src: string; poster?: string; active: boolean; compact: boolean; title: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [requested, setRequested] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = resolveImageUrl(src);
  useEffect(() => {
    if (active && !compact && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setRequested(true);
  }, [active, compact]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let visible = true;
    let disposed = false;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => {
      if (!disposed && active && visible && !document.hidden && !reduced?.matches) {
        const playing = element.play();
        playing?.catch(() => { /* Keep the poster if autoplay is unavailable. */ });
      } else element.pause();
    };
    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(entries => {
      visible = entries[0]?.isIntersecting ?? false; update();
    });
    observer?.observe(element);
    document.addEventListener('visibilitychange', update);
    reduced?.addEventListener?.('change', update);
    update();
    return () => {
      disposed = true; element.pause(); observer?.disconnect();
      document.removeEventListener('visibilitychange', update);
      reduced?.removeEventListener?.('change', update);
    };
  }, [active, requested, url]);
  if (compact || !requested || failed || !url) return <ResourceImage src={poster} alt={`${title}, animación`} fallback="Animación aún no disponible"/>;
  return <video ref={video} src={url} poster={resolveImageUrl(poster)} muted loop playsInline
    preload="none" disablePictureInPicture disableRemotePlayback aria-label={`${title}, animación`}
    onError={() => setFailed(true)}/>;
}
