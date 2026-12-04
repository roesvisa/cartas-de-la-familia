// @vitest-environment jsdom
import {act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it} from 'vitest';
import {App} from './App';
import {createFixture} from '../data/fixtures';
import {openPack} from '../domain/collection';
it('renders 30/45, all 45 slots and keeps the last pending slot accessible in the collection',async()=>{
 Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
 const data=createFixture();data.inventories[0].quantities=Object.fromEntries(data.cards.slice(0,30).map(c=>[c.id,1]));
 const repository={load:async()=>data,open:async(_:string,id:string)=>openPack(data,id)};
 const el=document.createElement('div');document.body.append(el);const root=createRoot(el);
 try {
 await act(async()=>root.render(<App repository={repository} authenticated/>));
 expect(el.textContent).toContain('30 / 45');
 const nav=Array.from(el.querySelectorAll('nav button')).find(b=>b.textContent?.includes('Colección')) as HTMLButtonElement;
 await act(async()=>nav.click());
 expect(el.querySelectorAll('button[aria-label*="copias"],button[aria-label*="por descubrir"]')).toHaveLength(45);
 const last=el.querySelector('button[aria-label="Carta 45, por descubrir"]');
 expect(last).not.toBeNull();expect(last?.querySelector('img[src="./figma/39744.svg"]')).not.toBeNull();
 expect(el.textContent).toContain('30 / 45');
 }finally{act(()=>root.unmount());el.remove();}
});
