// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { AnimatedCardBack } from './AnimatedCardBack';
let host: HTMLDivElement, root: Root;
let play: ReturnType<typeof vi.spyOn>, pause: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
 play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
 pause=vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
 vi.spyOn(document,'hidden','get').mockReturnValue(false);
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();});
function render(active: boolean,compact=false){act(()=>root.render(<AnimatedCardBack src="https://private.invalid/back.mp4" poster="/poster.webp" title="Test" active={active} compact={compact}/>));}
it('does not request video before the reverse is visible or for compact cards',()=>{
 render(false);expect(host.querySelector('video')).toBeNull();expect(play).not.toHaveBeenCalled();
 render(true,true);expect(host.querySelector('video')).toBeNull();expect(play).not.toHaveBeenCalled();
});
it('plays muted inline looping video only on the enlarged visible reverse, then pauses',()=>{
 render(true);const video=host.querySelector('video')!;
 expect(video.src).toContain('back.mp4');expect(video.muted).toBe(true);expect(video.loop).toBe(true);expect(video.playsInline).toBe(true);expect(video.preload).toBe('none');expect(play).toHaveBeenCalled();
 const count=pause.mock.calls.length;render(false);expect(pause.mock.calls.length).toBeGreaterThan(count);
});
it('pauses on background tabs and offscreen cards',()=>{
 let observerCallback: IntersectionObserverCallback=()=>{};
 vi.stubGlobal('IntersectionObserver',class {constructor(cb:IntersectionObserverCallback){observerCallback=cb;}observe(){}disconnect(){}});
 render(true);const before=pause.mock.calls.length;
 act(()=>observerCallback([{isIntersecting:false}] as IntersectionObserverEntry[],{} as IntersectionObserver));
 expect(pause.mock.calls.length).toBeGreaterThan(before);
 vi.spyOn(document,'hidden','get').mockReturnValue(true);
 act(()=>document.dispatchEvent(new Event('visibilitychange')));
 expect(host.querySelector('video')).not.toBeNull();
});
it('keeps the poster for reduced motion and falls back to it after a video failure',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true}));render(true);expect(host.querySelector('video')).toBeNull();
 vi.stubGlobal('matchMedia',()=>({matches:false}));render(false);render(true);
 act(()=>host.querySelector('video')!.dispatchEvent(new Event('error')));
 expect(host.querySelector('video')).toBeNull();expect(host.querySelector('img')?.getAttribute('src')).toBe('/poster.webp');
});
