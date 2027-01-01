import { notifyMetricsChanged, useMetricsUpdates } from "./useMemberPresence";
import { BirthdayInvitation, BirthdayCollection, birthdayPack } from "./BirthdayCollection";
import { useBirthdaySurprise } from "../application/useBirthdaySurprise";
import { CollectionArtworkContext, collectionArtwork } from "./CollectionArtwork";
import { restoreDestination, showLogin, useAccessRoute } from './useAccessRoute';
import { useState, useEffect, useEffectEvent, useLayoutEffect, useRef, useCallback } from "react";
import { preload } from "react-dom";
import {
  Search,
  LockKeyhole,
  Clock,
} from "lucide-react";
import type { CollectionRepository } from "../data/repository";
import { supabase } from "../data/supabaseClient";
import { COLLECTION_ID } from "../data/fixtures";
import { useCollection } from "../application/useCollection";
import { progress, ranking } from "../domain/collection";
import type { Card, Trade } from "../domain/models";
import {
  Button,
  Logo,
  Title,
  Navigation,
  EmptyState,
} from "./Components";
import type { Page } from "./Components";
import { Welcome, Login } from "./AuthScreens";
import { CardDetailFeed } from "./CardDiscovery";
import { CollectionGrid } from "./CollectionGrid";
import { SwipeToOpen } from "./SwipeToOpen";
import { PackCountdown } from "./PackCountdown";
import { PackReveal } from "./PackReveal";
import { TradeMvpView, unseenAcceptedTrades } from "./TradeMvpView";
import { RankingBoard } from "./RankingBoard";
import { CollectionSummary } from "./CollectionSummary";
import { ProfileMenu } from "./ProfileMenu";
import type { ProfileAuth } from "../application/profileAuth";
import { useTheme } from "../theme/ThemeProvider";
import { ACTIVE_THEME, applyTheme, clearCachedTheme, writeCachedTheme } from "../theme/themeConfig";
import { SeasonalSnowflakes, SeasonalBadge, SeasonalRibbon } from "./SeasonalDecorations";
import s from "./App.module.css";
const SHOW_SEARCH: boolean = false;
const routes: Record<Page, string> = {
  inicio: "#/inicio",
  album: "#/coleccion",
  trades: "#/intercambios",
  ranking: "#/ranking",
};

function currentPage(): Page {
  if (location.hash === routes.album) return "album";
  if (location.hash === routes.trades) return "trades";
  if (location.hash === routes.ranking) return "ranking";
  return "inicio";
}

export function App({ repository, authenticated = false, onSignOut, profileAuth }: { repository: CollectionRepository; authenticated?: boolean; onSignOut?: () => Promise<void>; profileAuth?: ProfileAuth }) {
  const theme = useTheme();
  const festive = theme === "navidad" || theme === "anio-nuevo";
  const [session, setSession] = useState<"welcome" | "signed">(
    authenticated ? "signed" : "welcome",
  );
  const access = useAccessRoute(session !== "signed");
  const [page, setPage] = useState<Page>(currentPage),
    [openingPage, setOpeningPage] = useState(false),
    [filter, setFilter] = useState("Todas"),
    [query, setQuery] = useState(""),
    [detail, setDetail] = useState<Card | null>(null);
  const [pendingTrades, setPendingTrades] = useState(0);
  const [acceptedTrades, setAcceptedTrades] = useState<Trade[]>([]);
  const observedAcceptances = useRef(new Set<string>());
  const tradeRefreshSequence = useRef(0);
  const model = useCollection(repository, COLLECTION_ID);
  const birthday = useBirthdaySurprise(Boolean(model.snapshot?.birthdayAccess));
  const [albumView, setAlbumView] = useState<"season" | "birthday">("season");
  const [openingKind, setOpeningKind] = useState<"normal" | "birthday">("normal");
  const isBirthday = openingKind === "birthday";
  const birthdayView = albumView === "birthday" && Boolean(model.snapshot?.birthdayAccess) && birthday.cards.length > 0;
  const revealedCards = isBirthday ? birthday.revealed : model.revealed;
  const openingBusy = isBirthday ? birthday.opening : model.opening;
  const openingError = isBirthday ? birthday.error : model.error;
  if (session === "signed" && page === "inicio" && model.loading) {
    preload(collectionArtwork(model.snapshot?.collection.id).pack, { as: "image", fetchPriority: "high" });
  }
  useEffect(() => {
    if (!authenticated) return;
    const refresh = () => { if (document.visibilityState === 'visible') void model.refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [authenticated, model.refresh]);
  const main = useRef<HTMLElement>(null);
  const albumScrollTop = useRef<number | null>(null);
  const [openingPhase, setOpeningPhase] = useState<
    "idle" | "opening" | "revealing"
  >("idle");
  const animationBusy = useRef(false);
  const mounted = useRef(true);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(fadeTimer.current);
    };
  }, []);
  async function animateOpen(): Promise<boolean> {
    if (animationBusy.current) return false;
    animationBusy.current = true;
    setOpeningPhase("opening");
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const [success] = await Promise.all([
      isBirthday ? birthday.open() : model.open(),
      new Promise((resolve) => setTimeout(resolve, reduced ? 120 : 956)),
    ]);
    if (!mounted.current) return success;
    if (!success) {
      setOpeningPhase("idle");
      animationBusy.current = false;
      return false;
    }
    notifyMetricsChanged();
    setOpeningPhase("revealing");
    fadeTimer.current = setTimeout(
      () => {
        setOpeningPhase("idle");
        animationBusy.current = false;
      },
      reduced ? 120 : 900,
    );
    return true;
  }
  useEffect(() => {
    main.current?.focus();
  }, [page, session, openingPage]);
  const data = model.snapshot,
    inv = data?.inventories.find(
      (i) => i.userId === data.user.id && i.collectionId === data.collection.id,
    );
  useEffect(() => {
    if (!data) return;
    const nextTheme = data.tradesAccess ? 'anio-nuevo' : ACTIVE_THEME;
    applyTheme(nextTheme);
    writeCachedTheme(nextTheme);
  }, [data?.tradesAccess]);
  const tradesAccess = authenticated && Boolean(data?.tradesAccess);
  const refreshTrades = useCallback(async () => {
    if (!tradesAccess || !data?.collection.id || !data?.user.id || document.visibilityState === 'hidden') return;
    const requestId = ++tradeRefreshSequence.current;
    const result = await supabase.rpc('list_trades', { cid: data.collection.id });
    if (requestId !== tradeRefreshSequence.current || result.error || !Array.isArray(result.data)) return;
    const trades = result.data as Trade[];
    setPendingTrades(trades.filter(t => t.status === 'pending' && t.toUser.id === data.user.id).length);
    const unread = unseenAcceptedTrades(trades, data.user.id);
    setAcceptedTrades(unread);
    if (unread.some(t => !observedAcceptances.current.has(t.id))) {
      unread.forEach(t => observedAcceptances.current.add(t.id));
      void model.refresh();
    }
  }, [tradesAccess, data?.collection.id, data?.user.id, model.refresh]);
  useEffect(() => {
    if (!tradesAccess) { setPendingTrades(0); setAcceptedTrades([]); return; }
    void refreshTrades();
    window.addEventListener('focus', refreshTrades);
    document.addEventListener('visibilitychange', refreshTrades);
    window.addEventListener('trade-mvp-updated', refreshTrades);
    const timer = window.setInterval(() => { void refreshTrades(); }, 60_000);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshTrades); document.removeEventListener('visibilitychange', refreshTrades); window.removeEventListener('trade-mvp-updated', refreshTrades); };
  }, [tradesAccess, refreshTrades]);
  useMetricsUpdates(tradesAccess, refreshTrades);
  const stats = progress(data?.cards ?? [], inv),
    available = data?.packs.filter((p) => p.status === "available").length ?? 0;
  const catalogReady = (data?.cards.filter(card => card.availableInPacks !== false).length ?? 0) >= 2;
  const canOpen = catalogReady && available > 0;
  const rows = data ? ranking(data).filter((r) => r.unique > 0) : [];
  function showPage(p: Page) {
    if (authenticated) void model.refresh();
    albumScrollTop.current = null;
    setPage(p);
    setDetail(null);
    setOpeningPage(false);
    model.closeReveal();
    birthday.clearReveal();
  }
  function navigate(p: Page) {
    if (location.hash !== routes[p]) history.pushState(null, "", routes[p]);
    showPage(p);
  }
  const syncRoute = useEffectEvent(() => {
    // Only own slash-prefixed routes. Auth callbacks also use the fragment.
    if (location.hash && !location.hash.startsWith("#/")) return;
    const next = currentPage();
    if (location.hash !== routes[next]) history.replaceState(history.state, "", routes[next]);
    if (next !== page) showPage(next);
  });
  useLayoutEffect(() => {
    if (session !== "signed") return;
    restoreDestination();
    syncRoute();
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, [session]);
  function openDetail(card: Card) {
    if (!quantity(card)) return;
    albumScrollTop.current = main.current?.scrollTop ?? 0;
    setDetail(card);
  }
  function closeDetail() {
    setDetail(null);
  }
  useLayoutEffect(() => {
    if (!detail && albumScrollTop.current !== null && main.current) {
      main.current.scrollTop = albumScrollTop.current;
      albumScrollTop.current = null;
    }
  }, [detail]);
  function start() {
    if (!canOpen) return;
    model.closeReveal();
    setOpeningKind("normal");
    setOpeningPage(true);
  }
  function startBirthday() {
    if (!birthday.event) return;
    birthday.clearReveal();
    setOpeningKind("birthday");
    setOpeningPage(true);
  }
  const quantity = (card: Card) => birthdayView ? (birthday.cards.some(owned => owned.id === card.id) ? 1 : 0) : inv?.quantities[card.id] ?? 0;
  const filtered = birthdayView ? birthday.cards :
    data?.cards.filter(
      (c) =>
        (filter === "Todas" || (c.category === filter && quantity(c) > 0)) &&
        c.title.toLocaleLowerCase("es").includes(query.toLocaleLowerCase("es")),
    ) ?? [];
  return (
    <CollectionArtworkContext.Provider value={data?.collection.id}>
    <div className={`${s.app} ${festive ? s.seasonalCanvas : ""} ${session === "signed" && !openingPage && !detail ? s.collectionCanvas : ""}`}>
      {session === "signed" && !openingPage && !detail && <SeasonalSnowflakes />}
      {openingPage && openingPhase !== "idle" && (
        <div
          aria-hidden="true"
          className={s.openingFlash}
          data-phase={openingPhase}
        />
      )}
      <main ref={main} tabIndex={-1} className={`${s.main} ${detail ? s.detailMain : ""}`}>
        {session === "welcome" && !access.login ? (
          <Welcome onEnter={access.enter} />
        ) : session === "welcome" ? (
          <Login
            onBack={access.back}
            onSuccess={() => setSession("signed")}
          />
        ) : model.loading ? (
          <p className={s.status} role="status">
            Cargando tu colección…
          </p>
        ) : !data ? (
          <div className={s.status} role="alert">
            <p>{model.error}</p>
            <Button onClick={model.reload}>Reintentar</Button>
            {onSignOut && <button type="button" onClick={() => { void onSignOut().catch(() => {}); }} className={s.logout}>Cerrar sesión</button>}
          </div>
        ) : openingPage && revealedCards.length && openingPhase !== "opening" ? (
          <PackReveal
            key={`${openingKind}-${data.packs.filter((p) => p.status === "opened").length}`}
            cards={revealedCards}
            birthday={isBirthday}
            available={!isBirthday && canOpen}
            onAlbum={() => { setAlbumView(isBirthday ? "birthday" : "season"); navigate("album"); }}
            onHome={() => navigate("inicio")}
            onNext={start}
          />
        ) : openingPage ? (
          <section className={s.opening}>
            <Title
              back={
                openingPhase === "idle" ? () => navigate("inicio") : undefined
              }
            >
              {isBirthday ? "Una sorpresa te espera" : "Abre tu sobre"}
            </Title>
            <p>
              {isBirthday ? <>Un regalo para descubrir, solo por hoy</> : <>Descubre <b>3</b> nuevas cartas</>}
            </p>
            <SwipeToOpen
              key={openingKind}
              disabled={openingBusy || (isBirthday ? !birthday.event : !canOpen)}
              artworkSrc={isBirthday ? birthdayPack : undefined}
              cardCount={isBirthday ? 1 : 3}
              onOpen={animateOpen}
            />
            <p role="status">
              {openingBusy
                ? "Abriendo…"
                : "Desliza de un borde al otro para rasgar, o toca el sobre"}
            </p>
            {openingError && <p role="alert">{openingError}</p>}
          </section>
        ) : detail ? (
          <CardDetailFeed
            cards={
              filtered.some((c) => c.id === detail.id && quantity(c) > 0)
                ? filtered.filter((c) => quantity(c) > 0)
                : [detail]
            }
            initialCardId={detail.id}
            quantities={quantity}
            onBack={closeDetail}
          />
        ) : (
          <>
            {model.error && <p role="alert">{model.error}</p>}
            {page === "inicio" && (
              <section className={s.home}>
                <header className={s.homeHeader}>
                  <Logo />
                  <ProfileMenu user={data.user} triggerClassName={s.profile} auth={profileAuth}
                    onSignOut={async () => {
                      clearCachedTheme();
                      applyTheme(ACTIVE_THEME);
                      if (onSignOut) await onSignOut();
                      else { showLogin(); setSession("welcome"); }
                    }} />
                  <img className={s.ghostCards} src="./figma/4b57a.svg" alt="" />
                  <h1>{theme === "anio-nuevo" ? `¡Feliz 2027, ${data.user.name}!` : `¡Hola, ${data.user.name}!`}</h1>
                  {data.collection.id !== COLLECTION_ID && <p>{data.collection.name}</p>}
                </header>
                <CollectionSummary
                  unique={stats.unique}
                  capacity={stats.total}
                  ownedTotal={stats.ownedTotal}
                  rank={stats.unique ? rows.findIndex((r) => r.id === data.user.id) + 1 : 0}
                  onRanking={() => navigate("ranking")}
                  onCollection={() => { setAlbumView("season"); navigate("album"); }}
                />
                {data.birthdayAccess && birthday.event && <BirthdayInvitation onOpen={startBirthday}/>}
                <section className={`${s.packPanel} ${festive ? s.seasonalPackPanel : ""}`}>
                  <SeasonalRibbon />
                  <div className={s.packHeader}>
                    <h2>Sobres disponibles</h2>
                    <span className={s.pill}>
                      <b>{available}</b> de 3
                    </span>
                  </div>
                  <div className={s.packSlots}>
                    {[0, 1, 2].map((i) =>
                      i < available ? (
                        <button key={i} type="button" disabled={!catalogReady} className={s.availablePack} onClick={start} aria-label={`Abrir sobre disponible ${i + 1}`}>
                          <img src={collectionArtwork(data.collection.id).pack} fetchPriority="high" alt="" />
                        </button>
                      ) : (
                        <div
                          key={i}
                          className={`${s.lockedPack} ${i === available ? s.lockedPackNext : ""}`}
                          aria-label="Espacio sin sobre"
                        >
                          <LockKeyhole />
                        </div>
                      ),
                    )}
                  </div>
                  {!catalogReady && <p>Las cartas de esta colección todavía se están preparando.</p>}
                  {canOpen && <Button onClick={start}>
                    {available === 3 ? "Abrir sobres" : "Abrir sobre"}
                  </Button>}
                  {authenticated && available < 3 && data.nextPackAt && data.serverNow && (
                    <PackCountdown nextPackAt={data.nextPackAt} serverNow={data.serverNow} onReady={model.refresh} />
                  )}
                  {!authenticated && available < 3 && (
                    <p className={s.timer}>
                      <Clock size={18} aria-hidden="true" /> Próximo sobre diario: simulado
                    </p>
                  )}
                </section>
              </section>
            )}
            {page === "album" && (
              <section className={s.album}>
                <header className={s.albumHeader}>
                  <div className={s.albumHeaderLeft}>
                    <h1>{birthdayView ? "Cumpleaños" : "Mi colección"}</h1>
                    {!birthdayView && (() => {
                      const spares = Math.max(0, stats.ownedTotal - stats.unique);
                      return (
                        <p className={s.albumSubtitle}>
                          {stats.unique} / {stats.total} cartas · {spares} {spares === 1 ? "repetida" : "repetidas"}
                        </p>
                      );
                    })()}
                  </div>
                  {festive && !birthdayView && <SeasonalBadge />}
                </header>
                {!birthdayView && (
                  <div className={s.albumProgressTrack} aria-hidden="true">
                    <span
                      className={s.albumProgressFill}
                      style={{ width: `${stats.total > 0 ? Math.min(100, Math.round((stats.unique / stats.total) * 100)) : 0}%` }}
                    />
                  </div>
                )}
                {data.birthdayAccess && birthday.cards.length > 0 && <div className={s.collectionPicker}>
                  <select aria-label="Cambiar colección" value={birthdayView ? "birthday" : "season"} onChange={event => {
                    setAlbumView(event.target.value as "season" | "birthday"); setFilter("Todas"); setQuery(""); albumScrollTop.current = null;
                  }}><option value="season">{data.collection.name}</option><option value="birthday">Cumpleaños</option></select>
                </div>}
                {birthdayView ? <BirthdayCollection cards={birthday.cards} loading={birthday.loading} error={birthday.error}
                  available={Boolean(birthday.event)} onOpen={openDetail} onDiscover={startBirthday} onRetry={() => void birthday.refresh()}/> : <>
                {SHOW_SEARCH && (
                  <label className={s.search}>
                    <Search size={22} />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Buscar por nombre…"
                      aria-label="Buscar por nombre"
                    />
                  </label>
                )}
                <div className={s.filters} aria-label="Filtrar por rareza">
                  {["Todas", "Común", "Rara", "Especial"].map((f) => {
                    const count = f === "Todas"
                      ? stats.unique
                      : data.cards.filter((c) => c.category === f && quantity(c) > 0).length;
                    const label = f === "Todas" ? "Todas" : { Común: "Comunes", Rara: "Raras", Especial: "Especiales" }[f];
                    return (
                      <button
                        key={f}
                        aria-pressed={filter === f}
                        onClick={() => setFilter(f)}
                      >
                        <span>{label}</span>
                        <small>{count}</small>
                      </button>
                    );
                  })}
                </div>
                {!stats.unique && !query && filter === "Todas" ? (
                  <EmptyState available={canOpen} onOpen={start} />
                ) : filtered.length ? (
                  <CollectionGrid key={filter} cards={filtered} quantity={quantity} onOpen={openDetail} />
                ) : (
                  <p className={s.noResults} role="status">
                    No hay cartas para este filtro.
                  </p>
                )}
                </>}
              </section>
            )}
            {page === "trades" && data.tradesAccess && (
              <TradeMvpView
                collectionId={data.collection.id}
                currentUser={data.user}
                cards={data.cards}
                quantities={inv?.quantities ?? {}}
                authenticated={authenticated}
                onChanged={() => void model.refresh()}
                onPendingCount={setPendingTrades}
              />
            )}
            {page === "trades" && !data.tradesAccess && (
              <section className={s.home}>
                <EmptyState available={canOpen} onOpen={start} />
              </section>
            )}
            {page === "ranking" && (
              <section className={s.ranking}>
                <header className={s.albumHeader}>
                  <div className={s.albumHeaderLeft}>
                    <h1>Ranking</h1>
                    {rows.length > 0 && (() => {
                      const myIndex = rows.findIndex(r => r.id === data.user.id);
                      const leader = rows[0];
                      const subtitle = myIndex === 0
                        ? `Vas en #1 · ${leader.unique} / ${stats.total} cartas`
                        : myIndex > 0 && myIndex < 3
                          ? `Vas en #${myIndex + 1} · ${rows[myIndex].unique === leader.unique ? 'Mismas cartas que #1' : `A ${leader.unique - rows[myIndex].unique} del #1`}`
                          : myIndex >= 3
                            ? `Vas en #${myIndex + 1} · ${rows[myIndex].unique === rows[2].unique ? 'Mismas cartas que el podio' : `A ${rows[2].unique - rows[myIndex].unique} del podio`}`
                            : `${stats.total} cartas en juego`;
                      return <p className={s.albumSubtitle}>{subtitle}</p>;
                    })()}
                  </div>
                  {festive && <SeasonalBadge />}
                </header>
                {rows.length ? (
                  <RankingBoard rows={rows} currentUserId={data.user.id} totalCards={stats.total} />
                ) : (
                  <EmptyState
                    ranking
                    available={canOpen}
                    onOpen={start}
                  />
                )}
              </section>
            )}
          </>
        )}
      </main>
      {session === "signed" &&
        data &&
        !openingPage &&
        !detail && <Navigation page={page} onChange={navigate} showTrades={Boolean(data.tradesAccess)} pendingTrades={pendingTrades + acceptedTrades.length} />}
    </div>
    </CollectionArtworkContext.Provider>
  );
}
