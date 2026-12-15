// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach,beforeEach,expect,it,vi } from 'vitest';
import { PhysicalCard } from './PhysicalCard';
import { CardTile } from './CardTile';
import { CardDetailFeed } from './CardDiscovery';
import { App } from './App';
import { createFixture } from '../data/fixtures';
import { cardMotion, gestureAngles, starDepthModifiers, starFinish, visualRarity } from './cardVisualConfig';
let host:HTMLDivElement,root:Root;
beforeEach(()=>{
 vi.useFakeTimers();Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
 vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>setTimeout(()=>cb(0),16));vi.stubGlobal('cancelAnimationFrame',clearTimeout);
 HTMLElement.prototype.setPointerCapture=vi.fn();
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 render('Común');
 vi.spyOn(host.querySelector('button')!,'getBoundingClientRect').mockReturnValue({width:300} as DOMRect);
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
function render(category:string,missing=false){act(()=>root.render(<PhysicalCard card={{...createFixture().cards[0],imageUrl:"/test-illustration.png",category,realisticImageUrl:missing?undefined:"/test-photo.png"}}/>));}
function pointer(type:string,x=0,y=0){const e=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperties(e,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});act(()=>host.querySelector('button')!.dispatchEvent(e));act(()=>vi.advanceTimersByTime(16));}
const button=()=>host.querySelector('button')!;
const withPreviews = {
 ...createFixture().cards[0], category: 'Rara',
 realisticImageUrl: '/photo.webp', imageUrl: '/drawing.webp',
 realisticThumbnailUrl: 'cards/thumbnails/realistic/nunoa/a.webp',
 illustratedThumbnailUrl: 'cards/thumbnails/illustrated/nunoa/b.webp',
};
const sources = () => Array.from(host.querySelectorAll('img'), img => img.getAttribute('src'));
it.each(['Rara', 'Especial'])('uses both %s thumbnails only in the grid',category=>{
 const card = {...withPreviews, category};
 act(()=>root.render(<CardTile card={card} quantity={1}/>));
 expect(sources()).toEqual([
  expect.stringMatching(/\/public\/cards\/thumbnails\/realistic\/nunoa\/a\.webp$/),
  expect.stringMatching(/\/public\/cards\/thumbnails\/illustrated\/nunoa\/b\.webp$/),
 ]);
 act(()=>root.render(<PhysicalCard card={card}/>));
 expect(sources()).toEqual(['/photo.webp','/drawing.webp']);
});
it('uses originals directly for absent or malformed thumbnails',()=>{
 const card = {...withPreviews,realisticThumbnailUrl:null,illustratedThumbnailUrl:'invalid'};
 act(()=>root.render(<CardTile card={card} quantity={1}/>));
 expect(sources()).toEqual(['/photo.webp','/drawing.webp']);
});
it('falls back independently on each side and stops if both sizes fail',()=>{
 act(()=>root.render(<CardTile card={withPreviews} quantity={1}/>));
 const fail = (index:number) => act(()=>host.querySelectorAll('img')[index].dispatchEvent(new Event('error')));
 fail(0);
 expect(sources()).toEqual(['/photo.webp',expect.stringContaining('thumbnails/illustrated')]);
 fail(1);
 expect(sources()).toEqual(['/photo.webp','/drawing.webp']);
 fail(0); fail(0);
 expect(sources()).toEqual([]);
 expect(host.textContent).toContain('Fotografía aún no disponible');
 expect(host.textContent).toContain('Imagen aún no disponible');
});
it('keeps the common back and skips card assets on locked tiles',()=>{
 const card = {...withPreviews,category:'Común'};
 act(()=>root.render(<CardTile card={card} quantity={1}/>));
 expect(sources()).toEqual([expect.stringContaining('thumbnails/realistic'),expect.stringContaining('family-card-back')]);
 act(()=>root.render(<CardTile card={card} quantity={0}/>));
 expect(sources().some(src=>src?.includes('thumbnails') || src?.endsWith('.webp'))).toBe(false);
});
it.each(['Común','Rara','Especial'])('tilts %s and applies rarity effects to both faces for rare and special',category=>{
 render(category);pointer('pointerdown');pointer('pointermove',45,15);
 expect(button().style.getPropertyValue('--turn')).toBe('30deg');expect(button().style.getPropertyValue('--tilt')).not.toBe('0deg');
 if (category==='Común') {
  expect(host.querySelectorAll('[data-rarity]').length).toBe(1);
  expect(host.querySelector('[aria-hidden="true"] [data-rarity]')).toBeNull();
 } else {
  expect(host.querySelectorAll('[aria-hidden="false"] [data-rarity]').length).toBe(1);
  expect(host.querySelectorAll('[aria-hidden="true"] [data-rarity]').length).toBe(1);
  expect(host.querySelectorAll('[data-rarity]').length).toBe(4);
 }
});
it.each(['Rara','Especial'])('shows photo then illustration for %s',category=>{
 render(category);
 expect(button().dataset.rear).toBe('false');
 expect(host.querySelector('[aria-hidden="false"] img')?.getAttribute('src')).toBe('/test-photo.png');
 expect(host.querySelector('[aria-hidden="true"] img')?.getAttribute('src')).toBe('/test-illustration.png');
 pointer('pointerdown');pointer('pointermove',135);
 expect(button().dataset.rear).toBe('true');
 expect(host.querySelector('[aria-hidden="false"] img')?.getAttribute('src')).toBe('/test-illustration.png');
});
it.each([30,80])('returns from %s degrees without changing face',degrees=>{
 pointer('pointerdown');pointer('pointermove',135*degrees/90);pointer('pointerup');
 expect(button().dataset.rear).toBe('false');expect(button().style.getPropertyValue('--turn')).toBe('0deg');
});
it.each([-1,1])('commits at 90 degrees in direction %s and requires a new gesture',direction=>{
 pointer('pointerdown');pointer('pointermove',direction*135);
 expect(button().dataset.rear).toBe('true');expect(button().style.getPropertyValue('--turn')).toBe(`${direction*180}deg`);
 act(()=>vi.advanceTimersByTime(600));pointer('pointermove',direction*600);expect(button().style.getPropertyValue('--turn')).toBe(`${direction*180}deg`);
 pointer('pointerup');pointer('pointerdown');pointer('pointermove',direction*135);
 expect(button().dataset.rear).toBe('false');expect(button().style.getPropertyValue('--turn')).toBe(`${direction*360}deg`);
});
it('reverses from the rear without a 360 degree jump',()=>{
 pointer('pointerdown');pointer('pointermove',135);pointer('pointerup');act(()=>vi.advanceTimersByTime(600));
 pointer('pointerdown');pointer('pointermove',-135);expect(button().style.getPropertyValue('--turn')).toBe('0deg');
});
it('preserves collection scrolling and cancels interrupted gestures',()=>{
 act(()=>root.render(<PhysicalCard card={createFixture().cards[0]} compact/>));
 pointer('pointerdown');pointer('pointermove',5,40);expect(button().dataset.rear).toBe('false');
 expect(HTMLElement.prototype.setPointerCapture).not.toHaveBeenCalled();
 pointer('pointerdown');pointer('pointermove',50,5);pointer('pointercancel');expect(button().style.getPropertyValue('--tilt')).toBe('0deg');expect(button().style.getPropertyValue('--turn')).toBe('0deg');
});
it('shows a neutral missing photo and still flips back',()=>{
 render('Especial',true);pointer('pointerdown');pointer('pointermove',135);
 expect(host.textContent).toContain('Fotografía aún no disponible');expect(button().dataset.rear).toBe('true');
});
it('handles failed photos without a broken image',()=>{
 act(()=>host.querySelector('img[alt$="fotografía"]')!.dispatchEvent(new Event('error')));expect(host.querySelectorAll('img')).toHaveLength(1);expect(host.textContent).toContain('Fotografía aún no disponible');
});
it('supports reduced motion and keyboard without a visible flip control',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true}));
 act(()=>button().dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
 expect(button().dataset.rear).toBe('true');expect(host.querySelectorAll('button')).toHaveLength(1);
});
it('keeps tap navigation but suppresses clicks after a drag',()=>{
 const open=vi.fn();act(()=>root.render(<PhysicalCard card={createFixture().cards[0]} compact onOpen={open}/>));
 pointer('pointerdown');pointer('pointerup');act(()=>button().dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));expect(open).toHaveBeenCalledTimes(1);
 pointer('pointerdown');pointer('pointermove',50);pointer('pointerup');act(()=>button().dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));expect(open).toHaveBeenCalledTimes(1);
});
it('centralizes sensitivity, bounded tilt, and only three rarity mappings',()=>{
 expect(gestureAngles(300*cardMotion.sensitivity,10000,300)).toEqual({y:90,x:-6});
 expect(['Común','Rara','Especial','Única'].map(visualRarity)).toEqual(['common','rare','special','common']);
});

it('tracks vertical touch movement in detail and uses 80% foil while dragging',()=>{
 render('Especial');pointer('pointerdown');pointer('pointermove',5,40);
 expect(button().style.getPropertyValue('--tilt')).not.toBe('0deg');
 expect(button().style.getPropertyValue('--foil-strength')).toBe('0.8');
 expect(HTMLElement.prototype.setPointerCapture).toHaveBeenCalled();
 pointer('pointerup');expect(button().style.getPropertyValue('--foil-strength')).toBe('0.4');
});

it('moves the metallic rim and iridescent light with touch, then resets',()=>{
 render('Especial');pointer('pointerdown');pointer('pointermove',30,10);
 expect(button().style.getPropertyValue('--rim-angle')).not.toBe('0deg');
 expect(button().style.getPropertyValue('--light-x')).not.toBe('50%');
 pointer('pointerup');expect(button().style.getPropertyValue('--rim-angle')).toBe('0deg');
});

it('does not cancel touch when implicit capture transfers from a card face to the button',()=>{
 pointer('pointerdown');pointer('pointermove',10);
 const lost=new Event('lostpointercapture',{bubbles:true});
 Object.defineProperty(lost,'pointerId',{value:1});
 act(()=>host.querySelector('[data-rarity]')!.dispatchEvent(lost));
 pointer('pointermove',60,5);
 expect(button().style.getPropertyValue('--turn')).toBe('40deg');
 pointer('pointermove',135);
 expect(button().dataset.rear).toBe('true');
});

it('resets on actual capture loss and accepts the next touch',()=>{
 pointer('pointerdown');pointer('pointermove',60);
 pointer('lostpointercapture');
 expect(button().style.getPropertyValue('--turn')).toBe('0deg');
 pointer('pointerdown');pointer('pointermove',60);
 expect(button().style.getPropertyValue('--turn')).toBe('40deg');
});
it('does not let a second finger cancel the active touch',()=>{
 pointer('pointerdown');pointer('pointermove',30);
 const cancel=new Event('pointercancel',{bubbles:true});Object.defineProperty(cancel,'pointerId',{value:2});
 act(()=>button().dispatchEvent(cancel));pointer('pointermove',60);
 expect(button().style.getPropertyValue('--turn')).toBe('40deg');
});

it('shows the shared emblem reverse for common cards after a touch flip',()=>{
 render('Común');
 expect(host.querySelector('[aria-hidden="false"] img')?.getAttribute('src')).toBe('/test-photo.png');
 expect(host.querySelector('img[src="/test-illustration.png"]')).toBeNull();
 pointer('pointerdown');pointer('pointermove',135);
 expect(button().dataset.rear).toBe('true');
 expect(button().getAttribute('aria-label')).toContain('dorso');
 expect(host.querySelector('[aria-hidden="false"] img')?.getAttribute('src')).toContain('family-card-back.svg');
});

it('renders scrollable owned-only detail feed without external title and starts at selected card',()=>{
 const cards=createFixture().cards.filter(c=>['moment-1','moment-7','moment-23','moment-28'].includes(c.id));
 const origOffsetTop=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'offsetTop');
 Object.defineProperty(HTMLElement.prototype,'offsetTop',{configurable:true,get(){
  const id=(this as HTMLElement).dataset?.cardId;
  const idx=cards.findIndex(c=>c.id===id);
  return idx>=0?idx*700:0;
 }});
 try {
  const onBack=vi.fn();
  act(()=>root.render(<CardDetailFeed cards={cards} initialCardId="moment-23" quantities={()=>1} onBack={onBack}/>));
  expect(host.querySelector('h1')).toBeNull();
  expect([...host.querySelectorAll<HTMLElement>('[data-card-id]')].map(el=>el.dataset.cardId)).toEqual(['moment-1','moment-7','moment-23','moment-28']);
  const feed=host.querySelector<HTMLElement>('[data-card-id]')!.parentElement!;
  expect(feed.scrollTop).toBe(1400);
  const card23=host.querySelector<HTMLButtonElement>('[data-card-id="moment-23"] button')!;
  vi.spyOn(card23,'getBoundingClientRect').mockReturnValue({width:300} as DOMRect);
  (HTMLElement.prototype.setPointerCapture as ReturnType<typeof vi.fn>).mockClear();
  const down=new MouseEvent('pointerdown',{bubbles:true,clientX:100,clientY:200,button:0});Object.defineProperties(down,{isPrimary:{value:true},pointerId:{value:9}});
  const move=new MouseEvent('pointermove',{bubbles:true,clientX:102,clientY:260,button:0});Object.defineProperties(move,{isPrimary:{value:true},pointerId:{value:9}});
  act(()=>card23.dispatchEvent(down));act(()=>card23.dispatchEvent(move));
  expect(HTMLElement.prototype.setPointerCapture).not.toHaveBeenCalled();
  act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Volver"]')!.click());
  expect(onBack).toHaveBeenCalledTimes(1);
 } finally {
  if (origOffsetTop) Object.defineProperty(HTMLElement.prototype,'offsetTop',origOffsetTop);
  else delete (HTMLElement.prototype as {offsetTop?:number}).offsetTop;
 }
});

it('skips unowned cards in detail and restores collection scroll position when returning',async()=>{
 const snap=createFixture();
 snap.inventories[0].quantities={'moment-1':1,'moment-7':2,'moment-23':1,'moment-28':1};
 const repo={load:vi.fn().mockResolvedValue(snap),open:vi.fn()};
 await act(async()=>{root.render(<App repository={repo} authenticated/>);});
 act(()=>[...host.querySelectorAll<HTMLButtonElement>('nav button')].find(b=>b.textContent?.includes('Colección'))!.click());
 await act(async()=>{});
 const main=host.querySelector('main')!;
 main.scrollTop=520;
 const tile23=[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')?.includes('Carta por descubrir 23'))!;
 act(()=>tile23.click());
 expect(host.querySelector('h1')).toBeNull();
 expect([...host.querySelectorAll<HTMLElement>('[data-card-id]')].map(el=>el.dataset.cardId)).toEqual(['moment-1','moment-7','moment-23','moment-28']);
 act(()=>host.querySelector<HTMLButtonElement>('[aria-label="Volver"]')!.click());
 expect(main.scrollTop).toBe(520);
});

it('smooth star targets follow touch without changing flip duration or ambient foil',()=>{
 render('Especial');pointer('pointerdown');
 expect(button().style.getPropertyValue('--star-strength')).toBe('0.56');
 const start=button().style.getPropertyValue('--star-color');
 const startMid=button().style.getPropertyValue('--star-mod-mid');
 pointer('pointermove',45,10);
 expect(button().style.getPropertyValue('--star-color')).not.toBe(start);
 expect(button().style.getPropertyValue('--star-mod-mid')).not.toBe(startMid);
 expect(button().style.getPropertyValue('--star-shift-x')).not.toBe('0.00%');
 pointer('pointerup');
 expect(button().style.getPropertyValue('--star-strength')).toBe('0.4');
 expect(cardMotion.flipMs).toBe(580);
});

it('keeps star depth opacity modifiers strictly positive, non-zero and capped at 60% effective opacity',()=>{
 for (let deg=-90; deg<=90; deg+=15) {
  const m=starDepthModifiers(deg, 3);
  expect(m.back).toBeGreaterThanOrEqual(0.35);
  expect(m.mid).toBeGreaterThanOrEqual(0.4);
  expect(m.front).toBeGreaterThanOrEqual(0.38);
  expect(starFinish.active * Math.max(m.back, m.mid, m.front)).toBeLessThanOrEqual(0.6);
  expect(m.brightFront).toBeGreaterThan(0.8);
 }
});

it('updates individual Special stars on both faces through the existing touch gesture',()=>{
 vi.stubGlobal('ResizeObserver',class {
  constructor(private callback:ResizeObserverCallback){}
  observe(target:Element){this.callback([{target,contentRect:{width:300,height:400}} as ResizeObserverEntry],this as unknown as ResizeObserver);}
  disconnect(){}
 });
 render('Especial');
 const faces=host.querySelectorAll('[data-rarity="special"][aria-hidden="true"]');
 expect(faces.length).toBeGreaterThan(0);
 const stars=[...host.querySelectorAll<HTMLElement>('[data-star-phase]')];
 expect(stars.length).toBeGreaterThan(0);
 const original=stars.map(star=>star.style.backgroundColor);
 pointer('pointerdown');pointer('pointermove',35,12);
 expect(stars.some((star,i)=>star.style.backgroundColor!==original[i])).toBe(true);
 expect(stars.some(star=>star.style.transform.includes('scale('))).toBe(true);
 const photo=host.querySelector('[aria-hidden="false"]')!;
 const illustration=host.querySelector('[aria-hidden="true"]')!;
 expect(photo.querySelectorAll('[data-star-phase]').length).toBe(illustration.querySelectorAll('[data-star-phase]').length);
 pointer('pointerup');
 expect(stars.every(star=>star.style.transform.endsWith('scale(1)'))).toBe(true);
});

it('coalesces high-frequency pointermove samples into a single RAF per frame and skips non-special star vars',()=>{
 const rafSpy=vi.fn((cb:FrameRequestCallback)=>setTimeout(()=>cb(0),16));
 const cancelSpy=vi.fn(clearTimeout);
 vi.stubGlobal('requestAnimationFrame',rafSpy);
 vi.stubGlobal('cancelAnimationFrame',cancelSpy);
 render('Rara');
 act(()=>{
  const down=new MouseEvent('pointerdown',{bubbles:true,clientX:0,clientY:0,button:0});
  Object.defineProperties(down,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});
  button().dispatchEvent(down);
  for (const x of [15,30,45]) {
   const move=new MouseEvent('pointermove',{bubbles:true,clientX:x,clientY:10,button:0});
   Object.defineProperties(move,{isPrimary:{value:true},pointerId:{value:1},pointerType:{value:'touch'}});
   button().dispatchEvent(move);
  }
 });
 expect(rafSpy).toHaveBeenCalledTimes(1);
 expect(cancelSpy).not.toHaveBeenCalled();
 act(()=>vi.advanceTimersByTime(16));
 expect(button().style.getPropertyValue('--turn')).toBe('30deg');
 expect(button().style.getPropertyValue('--star-color')).toBe('');
});

it('virtualizes offscreen Special star fields in CardDetailFeed beyond adjacent slides',()=>{
 vi.stubGlobal('ResizeObserver',class {
  constructor(private callback:ResizeObserverCallback){}
  observe(target:Element){this.callback([{target,contentRect:{width:300,height:400}} as ResizeObserverEntry],this as unknown as ResizeObserver);}
  disconnect(){}
 });
 const specials=createFixture().cards.slice(0,5).map((c,i)=>({...c,id:`sp-${i}`,category:'Especial',imageUrl:`/i-${i}.png`,realisticImageUrl:`/r-${i}.png`}));
 act(()=>root.render(<CardDetailFeed cards={specials} initialCardId="sp-0" quantities={()=>1} onBack={()=>{}}/>));
 const slides=[...host.querySelectorAll<HTMLElement>('[data-card-id]')];
 expect(slides[0].querySelectorAll('[data-star-phase]').length).toBeGreaterThan(0);
 expect(slides[1].querySelectorAll('[data-star-phase]').length).toBeGreaterThan(0);
 expect(slides[3].querySelectorAll('[data-star-phase]').length).toBe(0);
 expect(slides[4].querySelectorAll('[data-star-phase]').length).toBe(0);
});
