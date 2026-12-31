import { ResourceImage } from './ResourceImage';
import { Cake, Crown } from "lucide-react";
import type { User } from "../domain/models";
import s from "./RankingBoard.module.css";

const IGNACIA_ID = "921eb22f-7b4b-44a5-bbe2-cee7a2ec282a";
const IGNACIA_BIRTHDAY_END_MS = Date.parse("2026-12-27T23:59:59.999-03:00");

function isIgnaciaBirthday(userId: string): boolean {
  return userId === IGNACIA_ID && Date.now() <= IGNACIA_BIRTHDAY_END_MS;
}

type RankedUser = User & { unique: number };

export function RankingBoard({
  rows,
  currentUserId,
  totalCards = 45,
}: {
  rows: RankedUser[];
  currentUserId: string;
  totalCards?: number;
}) {
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);
  const pct = (count: number) =>
    totalCards > 0 ? Math.min(100, Math.round((count / totalCards) * 100)) : 0;

  return (
    <div className={s.board}>
      <ol
        className={s.podium}
        data-count={top.length}
        aria-label="Podio: primeros tres lugares"
      >
        {top.map((user, index) => {
          const place = index + 1;
          const isYou = user.id === currentUserId;
          const birthday = isIgnaciaBirthday(user.id);
          return (
            <li
              key={user.id}
              value={place}
              className={s.winner}
              data-place={place}
              data-you={isYou}
            >
              <div className={s.portrait}>
                {index === 0 && <Crown className={s.crown} aria-hidden="true" />}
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
                <ResourceImage src={user.avatarUrl} alt="" fallback={user.initials} />
                <b className={s.medal} aria-label={`Puesto ${place}`}>{place}</b>
              </div>
              <div className={s.nameRow}>
                <strong className={s.name}>{user.name}</strong>
                {isYou && <span className={s.youTag}>Tú</span>}
              </div>
              <div className={s.step}>
                <div className={s.stepScore}>
                  <strong>{user.unique}</strong>
                  <span>/{totalCards}</span>
                </div>
                <div className={s.progressTrack} aria-hidden="true">
                  <span className={s.progressFill} style={{ width: `${pct(user.unique)}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {rest.length > 0 && (
        <ol className={s.list} start={4} aria-label="Ranking desde el cuarto lugar">
          {rest.map((user, index) => {
            const place = index + 4;
            const isYou = user.id === currentUserId;
            const birthday = isIgnaciaBirthday(user.id);
            return (
              <li key={user.id} value={place} data-you={isYou}>
                <span className={s.position} aria-label={`Puesto ${place}`}>{place}</span>
                <div className={s.listAvatar}>
                  <ResourceImage src={user.avatarUrl} alt="" fallback={user.initials} />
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
                <div className={s.listInfo}>
                  <div className={s.listNameRow}>
                    <strong>{user.name}</strong>
                    {isYou && <span className={s.youTag}>Tú</span>}
                  </div>
                  <div className={s.listTrack} aria-hidden="true">
                    <span className={s.listFill} style={{ width: `${pct(user.unique)}%` }} />
                  </div>
                </div>
                <span className={s.count}>
                  <b>{user.unique}</b>
                  <small> cartas</small>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
