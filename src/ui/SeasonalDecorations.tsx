import { useEffect, useId, useRef } from 'react';
import { useTheme } from '../theme/ThemeProvider';
import s from './SeasonalDecorations.module.css';
function Snowflake() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" aria-hidden="true" focusable="false"><path d="M12 2v20M3.34 7l17.32 10M3.34 17L20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M7 19l1-4-4-1M17 5l-1 4 4 1" /></svg>;
}
function Sparkle() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M12 1.5C12.7 7.4 16.6 11.3 22.5 12C16.6 12.7 12.7 16.6 12 22.5C11.3 16.6 7.4 12.7 1.5 12C7.4 11.3 11.3 7.4 12 1.5Z" />
    </svg>
  );
}
const NY_COLORS = ['#f7e6b2', '#e6c26e', '#fff4d4', '#b9d0f2'];

type Rocket = { x: number; y: number; vx: number; vy: number; targetY: number; color: string; trail: Array<{ x: number; y: number }> };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string };

function NewYearFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    let lastTime = performance.now();
    let nextLaunchIn = 650;
    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const launch = () => {
      if (width <= 0 || height <= 0) return;
      // Aim at open upper sky pockets above headings and away from right-side badges.
      const leftPocket = Math.random() < 0.5;
      const x = leftPocket
        ? width * (0.28 + Math.random() * 0.22)
        : width * (0.58 + Math.random() * 0.16);
      const targetY = Math.min(22 + Math.random() * 68, height * 0.12);
      const color = NY_COLORS[Math.floor(Math.random() * NY_COLORS.length)];
      rockets.push({
        x,
        y: Math.min(height * 0.24, 195),
        vx: (Math.random() - 0.5) * 10,
        vy: -(165 + Math.random() * 60),
        targetY,
        color,
        trail: [],
      });
    };

    const burst = (x: number, y: number, color: string) => {
      const count = 16 + Math.floor(Math.random() * 6);
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const speed = 22 + Math.random() * 32;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.78 + Math.random() * 0.45,
          color,
        });
      }
    };

    const frame = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx!.clearRect(0, 0, width, height);

      nextLaunchIn -= dt * 1000;
      if (nextLaunchIn <= 0 && rockets.length + (sparks.length > 26 ? 1 : 0) < 2) {
        launch();
        nextLaunchIn = 2300 + Math.random() * 2400;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 8) r.trail.shift();
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        r.vy *= 0.992;

        if (r.trail.length > 1) {
          ctx!.beginPath();
          ctx!.moveTo(r.trail[0].x, r.trail[0].y);
          for (let j = 1; j < r.trail.length; j++) ctx!.lineTo(r.trail[j].x, r.trail[j].y);
          ctx!.strokeStyle = r.color;
          ctx!.globalAlpha = 0.34;
          ctx!.lineWidth = 1.4;
          ctx!.stroke();
        }
        ctx!.globalAlpha = 0.85;
        ctx!.fillStyle = r.color;
        ctx!.beginPath();
        ctx!.arc(r.x, r.y, 1.8, 0, Math.PI * 2);
        ctx!.fill();

        if (r.y <= r.targetY || r.vy >= -24) {
          burst(r.x, r.y, r.color);
          rockets.splice(i, 1);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        p.vx *= 0.975;
        p.vy = p.vy * 0.975 + 28 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = (1 - p.life / p.maxLife) ** 1.4;
        ctx!.globalAlpha = alpha * 0.78;
        ctx!.fillStyle = p.color;
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, 1.15 + (1 - p.life / p.maxLife) * 0.65, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalAlpha = 1;
      raf = window.requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      } else if (!raf) {
        lastTime = performance.now();
        raf = window.requestAnimationFrame(frame);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    raf = window.requestAnimationFrame(frame);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} className={s.fireworks} aria-hidden="true" />;
}

export function SeasonalSnowflakes() {
  const theme = useTheme();
  if (theme === 'anio-nuevo') {
    return (
      <>
        <NewYearFireworks />
        <div className={s.sparkles} aria-hidden="true" data-seasonal="sparkles">
          {[0, 1, 2, 3, 4, 5, 6].map(n => <span key={n}><Sparkle /></span>)}
        </div>
      </>
    );
  }
  if (theme !== 'navidad') return null;
  return <div className={s.snow} aria-hidden="true" data-seasonal="snow">{[0,1,2,3,4,5].map(n=><span key={n}><Snowflake /></span>)}</div>;
}
export function SeasonalBadge() {
  const theme = useTheme();
  if (theme === 'anio-nuevo') {
    return <span className={s.badge} data-seasonal="badge"><Sparkle />2027</span>;
  }
  if (theme !== 'navidad') return null;
  return <span className={s.badge} data-seasonal="badge"><Snowflake />Navidad</span>;
}
export function SeasonalHolly({ placement = 'summary' }: { placement?: 'summary' | 'crown' }) {
  const id = useId().replace(/:/g, '');
  const theme = useTheme();
  if (theme === 'anio-nuevo') {
    if (placement !== 'summary') return null;
    return (
      <svg className={s.nyAccent} data-seasonal="ny-accent" viewBox="0 0 64 16" fill="none" aria-hidden="true" focusable="false">
        <path d="M2 2H48" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.5" />
        <path d="M56 1.5C56.4 5 58.6 7.2 62 7.6C58.6 8 56.4 10.2 56 13.7C55.6 10.2 53.4 8 50 7.6C53.4 7.2 55.6 5 56 1.5Z" fill="currentColor" />
      </svg>
    );
  }
  if (theme !== 'navidad') return null;
  return <svg className={`${s.holly} ${s[placement]}`} data-seasonal="holly" viewBox="0 0 72 64" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-leaf`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#a1b84a"/><stop offset=".45" stopColor="#4c7e25"/><stop offset="1" stopColor="#173d19"/></linearGradient>
      <radialGradient id={`${id}-berry`} cx=".3" cy=".25" r=".8"><stop stopColor="#ff8d65"/><stop offset=".25" stopColor="#f44329"/><stop offset=".62" stopColor="#c91f16"/><stop offset="1" stopColor="#710c13"/></radialGradient>
    </defs>
    <g fill={`url(#${id}-leaf)`} stroke="#35581e" strokeWidth=".7">
      <path d="M37 29C24 30 18 23 8 22L10 16 2 9 13 10 16 3 23 9 30 8 29 16 36 19Z"/>
      <path d="M40 32L49 29 52 36 61 34 60 43 69 49 61 51 64 61 54 56 48 61 47 51 39 48 43 42Z"/>
      <path d="M37 31L30 27 30 19 36 20 40 12 43 18 49 17 47 25 50 29 43 32Z"/>
    </g>
    <g fill="none" stroke="#b5cb69" strokeWidth=".8" opacity=".65"><path d="M9 11L36 28M19 14l1 7M27 18l-1 7M43 35l17 21M49 43l8-2M51 47l-1 7M40 29l3-10"/></g>
    <g fill={`url(#${id}-berry)`} stroke="#941a13" strokeWidth=".6"><circle cx="39" cy="26" r="7"/><circle cx="32" cy="36" r="7.5"/><circle cx="46" cy="37" r="7.5"/></g>
    <g fill="#ffccac" opacity=".8"><ellipse cx="37" cy="23" rx="2" ry="1.3"/><ellipse cx="30" cy="33" rx="2" ry="1.3"/><ellipse cx="44" cy="34" rx="2" ry="1.3"/></g>
  </svg>;
}
export function SeasonalRibbon() {
  const id = useId().replace(/:/g, '');
  const theme = useTheme();
  if (theme === 'anio-nuevo') {
    return (
      <div className={s.nyCorners} data-seasonal="ny-corners" aria-hidden="true">
        <svg className={s.nyCornerLeft} viewBox="0 0 36 32" fill="none" focusable="false">
          <path d="M2 24V12C2 6.5 6.5 2 12 2H26" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.65" />
          <path d="M8 20V12C8 9.8 9.8 8 12 8H20" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeOpacity="0.35" />
          <path d="M12 10L12.7 11.8L14.5 12.5L12.7 13.2L12 15L11.3 13.2L9.5 12.5L11.3 11.8L12 10Z" fill="currentColor" />
        </svg>
        <svg className={s.nyCornerRight} viewBox="0 0 36 32" fill="none" focusable="false">
          <path d="M2 24V12C2 6.5 6.5 2 12 2H26" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.65" />
          <path d="M8 20V12C8 9.8 9.8 8 12 8H20" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round" strokeOpacity="0.35" />
          <path d="M12 10L12.7 11.8L14.5 12.5L12.7 13.2L12 15L11.3 13.2L9.5 12.5L11.3 11.8L12 10Z" fill="currentColor" />
        </svg>
      </div>
    );
  }
  if (theme !== 'navidad') return null;
  return <div className={s.ribbons} data-seasonal="ribbons" aria-hidden="true">
    <svg className={s.bow} viewBox="0 0 80 94" focusable="false">
      <defs><linearGradient id={`${id}-ribbon`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ff6540"/><stop offset=".3" stopColor="#d32c24"/><stop offset=".62" stopColor="#83101d"/><stop offset="1" stopColor="#eb482b"/></linearGradient></defs>
      <g fill={`url(#${id}-ribbon)`} stroke="#e7ae46" strokeWidth="1.1" strokeLinejoin="round">
        <path d="M8 90L9 70 63 9 78 9Z"/>
        <path d="M30 36L16 72 28 66 36 74 40 39Z"/>
        <path d="M32 34L53 60 52 48 67 49 39 29Z"/>
        <path d="M31 34C14 27 20 2 29 6 40 10 44 25 36 35Z"/>
        <path d="M33 32C42 12 63 9 64 18 63 28 46 39 36 38Z"/>
        <path d="M31 35C13 29 1 35 6 44 11 53 25 50 34 39Z"/>
        <path d="M33 36C44 33 58 36 60 43L45 47 36 40Z"/>
      </g>
      <g fill="none" stroke="#ff9d61" strokeWidth="1" opacity=".8"><path d="M26 10Q24 24 33 31M59 18Q46 20 38 33M9 40Q22 35 29 38M23 61l10-20"/></g>
      <ellipse cx="34" cy="36" rx="6" ry="7" fill={`url(#${id}-ribbon)`} stroke="#e7ae46" strokeWidth="1"/>
    </svg>
    <svg className={s.cornerRibbon} viewBox="0 0 72 62" focusable="false"><path d="M0 0H17L72 47V62Z" fill={`url(#${id}-ribbon)`}/><path d="M2 1L71 60M16 1L71 48" stroke="#f3cb64" strokeWidth="1.5" fill="none"/><path d="M8 1L71 54" stroke="#ff8760" strokeOpacity=".6" fill="none"/></svg>
  </div>;
}
