// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { applyTheme, resolveTheme } from './themeConfig';
import { ThemeProvider } from './ThemeProvider';
import { SeasonalBadge, SeasonalHolly, SeasonalRibbon, SeasonalSnowflakes } from '../ui/SeasonalDecorations';
import indexHtml from '../../index.html?raw';
import robotsTxt from '../../public/robots.txt?raw';
it('validates configuration and falls back to Obsidian',()=>{
 for(const value of [null,undefined,'other',{},'NAVIDAD',1]) expect(resolveTheme(value)).toBe('default');
 expect(resolveTheme('navidad')).toBe('navidad');expect(resolveTheme('anio-nuevo')).toBe('anio-nuevo');expect(resolveTheme('default')).toBe('default');
});
it('reacts to the root theme and removes all seasonal markup on default',async()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 try {
 applyTheme('default');
 await act(async()=>root.render(<ThemeProvider><SeasonalSnowflakes/><SeasonalBadge/><SeasonalHolly/><SeasonalRibbon/></ThemeProvider>));
 expect(host.innerHTML).toBe('');
 await act(async()=>{applyTheme('navidad');});
 expect(host.querySelectorAll('[data-seasonal]')).toHaveLength(4);
 expect(host.querySelectorAll('[data-seasonal="snow"] svg')).toHaveLength(6);
 expect(host.textContent).toBe('Navidad');
 await act(async()=>{applyTheme('anio-nuevo');});
 expect(host.querySelectorAll('[data-seasonal]')).toHaveLength(4);
 expect(host.querySelectorAll('[data-seasonal="sparkles"] svg')).toHaveLength(7);
 expect(host.textContent).toBe('2027');
 await act(async()=>{document.documentElement.setAttribute('data-theme','default');});
 expect(host.innerHTML).toBe('');
 } finally {act(()=>root.unmount());host.remove();applyTheme('default');}
});
it('blocks search engine indexing and enforces strict CSP and referrer headers in index.html',()=>{
 expect(indexHtml).toContain('name="robots" content="noindex, nofollow, noarchive"');
 expect(indexHtml).toContain('name="referrer" content="same-origin"');
 expect(indexHtml).toContain('http-equiv="Content-Security-Policy"');
 expect(indexHtml).toContain("script-src 'self'");
 expect(indexHtml).toContain('https://bkkyustjpclrssqrkrck.supabase.co');
 expect(robotsTxt).toContain('User-agent: *');
 expect(robotsTxt).toContain('Disallow: /');
});
