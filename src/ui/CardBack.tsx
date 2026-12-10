import { memo } from 'react';
import s from './CardBack.module.css';
/** Same neutral reverse for unopened packs and owned common cards. */
export const CardBack = memo(function CardBack() {
  return <span className={s.surface} aria-hidden="true"><img src="./cards/optimized/family-card-back.png" alt="" decoding="async" draggable={false}/></span>;
});
