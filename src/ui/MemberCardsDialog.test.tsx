// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import MemberCardsDialog from './MemberCardsDialog';
const { rpc, sign } = vi.hoisted(() => ({ rpc: vi.fn(), sign: vi.fn() }));
vi.mock('../data/supabaseClient', () => ({ supabase: { rpc } }));
vi.mock('../data/privateArtwork', () => ({ signPrivateArtwork: sign }));
let root: Root, host: HTMLDivElement;
beforeEach(() => {
 Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
 HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open',''); };
 HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
 vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue({ left:20,top:20,right:320,bottom:420,width:300,height:400 } as DOMRect);
 sign.mockImplementation(async (_client, paths: string[]) => new Map(paths.filter(p => p?.startsWith('naviweed-cards/')).map(p => [p,'https://signed.invalid/'+p])));
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(() => { act(() => root.unmount());host.remove();vi.restoreAllMocks();rpc.mockReset();sign.mockReset(); });
function pointer(el: Element,type: string,x: number,y=100) {
 const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});
 Object.defineProperties(event,{pointerId:{value:1},isPrimary:{value:true}});
 act(() => el.dispatchEvent(event));
}
for(const collection of ['familia-2026','naviweed']) it(`opens full faces, flips and dismisses only the upper dialog in ${collection}`,async () => {
 const close=vi.fn();const prefix=collection==='naviweed'?'naviweed-cards/':'https://images.invalid/';
 rpc.mockImplementation((name: string) => ({ abortSignal: async () => ({error:null,data:name==='admin_member_cards'
  ? [{id:'card',number:1,title:'Carta',category:'Rara',quantity:2,image_url:prefix+'back.webp',thumbnail_url:null}]
  : {id:'card',collectionId:collection,number:1,title:'Carta',category:'Rara',imageUrl:prefix+'back.webp',realisticImageUrl:prefix+'front.webp'} }) }));
 await act(async () => root.render(<MemberCardsDialog userId="member" name="Persona" collectionId={collection} onClose={close}/>));
 const outer=host.querySelector('dialog')!;
 // Interior clicks and drags ending on the backdrop do not dismiss.
 pointer(outer,'pointerdown',100);pointer(outer,'pointerup',100);expect(close).not.toHaveBeenCalled();
 pointer(host.querySelector('h2')!,'pointerdown',100);pointer(outer,'pointerup',0);expect(close).not.toHaveBeenCalled();
 await act(async () => (host.querySelector('button[aria-label^="Ampliar"]') as HTMLButtonElement).click());
 expect(rpc).toHaveBeenCalledWith('admin_member_card_detail',{target:'member',collection_key:collection,card_key:'card'});
 const preview=host.querySelector('dialog[aria-label^="Vista ampliada"]')!;
 const card=preview.querySelector('button[data-rear]')!;
 expect(card.querySelector('img[alt="Carta, fotografía"]')?.getAttribute('src')).toContain('front.webp');
 expect(card.querySelector('img[alt="Carta, dibujo"]')?.getAttribute('src')).toContain('back.webp');
 act(() => card.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'ArrowRight'})));
 expect(card.getAttribute('data-rear')).toBe('true');
 pointer(card,'pointerdown',100);pointer(preview,'pointerup',0);expect(host.querySelectorAll('dialog')).toHaveLength(2);
 pointer(preview,'pointerdown',0);pointer(preview,'pointerup',0);expect(host.querySelectorAll('dialog')).toHaveLength(1);expect(close).not.toHaveBeenCalled();
 pointer(outer,'pointerdown',0);pointer(outer,'pointerup',0);expect(close).toHaveBeenCalledOnce();
});
it('closes the loading preview with Escape and ignores its late response',async () => {
 const close=vi.fn();let resolve: (value:unknown)=>void=()=>{};
 rpc.mockImplementation((name:string) => ({abortSignal: () => name==='admin_member_cards'
  ? Promise.resolve({data:[{id:'card',number:1,title:'Carta',category:'Común',quantity:1,image_url:null,thumbnail_url:null}],error:null})
  : new Promise(r=>{resolve=r;})}));
 await act(async () => root.render(<MemberCardsDialog userId="member" name="Persona" collectionId="familia-2026" onClose={close}/>));
 await act(async () => (host.querySelector('button[aria-label^="Ampliar"]') as HTMLButtonElement).click());
 const preview=host.querySelector('dialog[aria-label^="Vista ampliada"]')!;
 act(()=>preview.dispatchEvent(new Event('cancel',{bubbles:true,cancelable:true})));
 expect(host.querySelectorAll('dialog')).toHaveLength(1);expect(close).not.toHaveBeenCalled();
 await act(async()=>resolve({data:null,error:null}));
 expect(host.querySelectorAll('dialog')).toHaveLength(1);
});
