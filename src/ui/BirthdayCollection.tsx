import { ChevronRight, Gift } from 'lucide-react';
import type { Card } from '../domain/models';
import { CollectionGrid } from './CollectionGrid';
import s from './BirthdayCollection.module.css';
export const birthdayPack = './cards/optimized/sobre-cumpleanos.webp';
export function BirthdayInvitation({onOpen}:{onOpen:()=>void}) {
 return <button type="button" className={s.invitation} onClick={onOpen} aria-label="Descubrir sorpresa de hoy">
  <img src={birthdayPack} alt="" width="40" height="63"/>
  <span><strong>Hoy es un día especial</strong><small>Descubre una sorpresa. Solo por hoy.</small></span>
  <ChevronRight aria-hidden="true"/>
 </button>;
}
export function BirthdayCollection({cards,loading,error,available,onOpen,onDiscover,onRetry}:{
 cards:Card[];loading:boolean;error:string;available:boolean;onOpen:(card:Card)=>void;onDiscover:()=>void;onRetry:()=>void;
}) {
 return <>
  <p className={s.description}>Tus recuerdos de cumpleaños, siempre contigo.</p>
  {error && <div role="alert"><p>{error}</p><button className={s.action} onClick={onRetry}>Reintentar</button></div>}
  {loading && !cards.length ? <p role="status">Cargando cumpleaños…</p> : cards.length ? <>
   <p className={s.count}>{cards.length} {cards.length===1?'carta guardada':'cartas guardadas'}</p>
   <CollectionGrid cards={cards} quantity={()=>1} onOpen={onOpen}/>
  </> : !error && <section className={s.empty}>
   <Gift size={36} aria-hidden="true"/><h2>Aquí se guardan las sorpresas</h2>
   <p>Las cartas que descubras en los sobres de cumpleaños aparecerán aquí.</p>
   {available && <button className={s.action} onClick={onDiscover}>Descubrir sorpresa</button>}
  </section>}
 </>;
}
