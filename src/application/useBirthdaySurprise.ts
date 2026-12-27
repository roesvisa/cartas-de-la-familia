import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import { signPrivateArtwork } from '../data/privateArtwork';
import type { Card, RevealedCard } from '../domain/models';

interface BirthdayState { serverNow: string; event: { id: string; expiresAt: string } | null; cards: Card[]; }
const fields = ['imageUrl','realisticImageUrl','realisticThumbnailUrl','illustratedThumbnailUrl','backVideoUrl','backVideoPosterUrl'] as const;
async function hydrate(cards: Card[]) {
 const urls=await signPrivateArtwork(supabase,cards.flatMap(card=>fields.map(field=>card[field])));
 return cards.map(card=>{const next={...card};for(const field of fields){const signed=urls.get(card[field]??'');if(signed)next[field]=signed;}return next;});
}
export function useBirthdaySurprise(enabled: boolean) {
 const [state,setState]=useState<BirthdayState>();
 const [revealed,setRevealed]=useState<RevealedCard[]>([]);
 const [opening,setOpening]=useState(false);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [now,setNow]=useState(Date.now);
 const offset=useRef(0),busy=useRef(false),version=useRef(0),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;version.current++;};},[]);
 const refresh=useCallback(async()=>{
  if(!enabled||busy.current)return;
  const request=++version.current;setLoading(true);setError('');
  try{
   const {data,error}=await supabase.rpc('test_birthday_state');
   if(error||!data||!Array.isArray(data.cards))throw new Error('Unavailable');
   const next=data as BirthdayState;next.cards=await hydrate(next.cards);
   if(mounted.current&&request===version.current){offset.current=Date.parse(next.serverNow)-Date.now();setNow(Date.now());setState(next);}
  }catch{if(mounted.current&&request===version.current)setError('No pudimos cargar tus cumpleaños.');}
  finally{if(mounted.current&&request===version.current)setLoading(false);}
 },[enabled]);
 useEffect(()=>{if(enabled)void refresh();else{version.current++;setState(undefined);setRevealed([]);setError('');setLoading(false);}},[enabled,refresh]);
 useEffect(()=>{
  if(!enabled)return;
  const update=()=>{setNow(Date.now());if(document.visibilityState==='visible')void refresh();};
  const timer=window.setInterval(()=>setNow(Date.now()),30_000);
  window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);
  return()=>{clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
 },[enabled,refresh]);
 const event=state?.event&&Date.parse(state.event.expiresAt)>now+offset.current?state.event:null;
 async function open(){
  if(!enabled||!event||busy.current)return false;
  busy.current=true;version.current++;setOpening(true);setError('');
  try{
   const {data,error}=await supabase.rpc('open_test_birthday_pack',{event_key:event.id});
   if(error||!data?.state||!Array.isArray(data.revealed)||data.revealed.length!==1)throw new Error('Unavailable');
   const cards=await hydrate(data.state.cards as Card[]);
   const card=cards.find(card=>card.id===data.revealed[0].card.id);
   if(!card)throw new Error('Missing card');
   if(mounted.current){setState({...data.state,cards});setRevealed([{card,duplicate:false}]);}
   return true;
  }catch{if(mounted.current)setError('No pudimos confirmar la sorpresa. Reintenta: no perderás tu regalo.');return false;}
  finally{busy.current=false;if(mounted.current)setOpening(false);}
 }
 return {event,cards:state?.cards??[],revealed,opening,loading,error,refresh,open,clearReveal:()=>setRevealed([])};
}
