import { ResourceImage } from './ResourceImage';
import { Cake, Crown } from "lucide-react";
import type { User } from "../domain/models";
import { SeasonalHolly } from "./SeasonalDecorations";
import s from "./RankingBoard.module.css";

const IGNACIA_ID = "921eb22f-7b4b-44a5-bbe2-cee7a2ec282a";
const IGNACIA_BIRTHDAY_END_MS = Date.parse("2026-12-27T23:59:59.999-03:00");

function isIgnaciaBirthday(userId: string): boolean {
  return userId === IGNACIA_ID && Date.now() <= IGNACIA_BIRTHDAY_END_MS;
}

type RankedUser = User & { unique: number };
export function RankingBoard({ rows, currentUserId }: { rows: RankedUser[]; currentUserId: string }) {
  return (
    <div className={s.board}>
      <ol className={s.podium} aria-label="Podio: primeros tres lugares">
        {rows.slice(0, 3).map((user, index) => {
          const birthday = isIgnaciaBirthday(user.id);
          return (
            <li key={user.id} value={index + 1} className={s.winner} data-place={index + 1} data-you={user.id === currentUserId}>
              <div className={s.portrait}>
                {index === 0 && <><Crown className={s.crown} aria-hidden="true" /><SeasonalHolly placement="crown" /></>}
                {birthday && (
                  <span
                    className={`${s.birthdayBadge} ${index === 0 ? s.birthdayBadgeCorner : s.birthdayBadgeTop}`}
                    role="img"
                    aria-label="¡Feliz cumpleaños!"
                    title="¡Feliz cumpleaños!"
                  >
                    <Cake size={15} aria-hidden="true" />
                  </span>
                )}
                <ResourceImage src={user.avatarUrl} alt="" fallback={user.initials}/>
                <b className={s.medal} aria-label={`Puesto ${index + 1}`}>{index + 1}</b>
              </div>
              <strong className={s.name}>{user.name}</strong>
              <div className={s.identity} aria-hidden="true" />
              <div className={s.step}>
                <strong>{String(user.unique).padStart(2, "0")}</strong>
                <span>cartas</span>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length > 3 && (
        <ol className={s.list} start={4} aria-label="Ranking desde el cuarto lugar">
          {rows.slice(3).map((user, index) => {
            const birthday = isIgnaciaBirthday(user.id);
            return (
              <li key={user.id} value={index + 4} data-you={user.id === currentUserId}>
                <span className={s.position} aria-label={`Puesto ${index + 4}`}>{index + 4}</span>
                <div className={s.listAvatar}>
                  <ResourceImage src={user.avatarUrl} alt="" fallback={user.initials}/>
                  {birthday && (
                    <span
                      className={`${s.birthdayBadge} ${s.birthdayBadgeList}`}
                      role="img"
                      aria-label="¡Feliz cumpleaños!"
                      title="¡Feliz cumpleaños!"
                    >
                      <Cake size={11} aria-hidden="true" />
                    </span>
                  )}
                </div>
                <strong>{user.name}</strong>
                <span className={s.count}>{String(user.unique).padStart(2, "0")} cartas</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
