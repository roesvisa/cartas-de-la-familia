import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronLeft, House, Grid2X2, ArrowLeftRight, Trophy } from "lucide-react";
import s from "./App.module.css";
import { useCollectionArtwork } from "./CollectionArtwork";
export function Button({
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`${s.cta} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function Logo() {
  const artwork = useCollectionArtwork();
  return (
    <div className={s.logo} role="img" aria-label={artwork.label}>
      <img src={artwork.logo} width="73" height="53" alt="" />
      <img className={s.logoLeft} src="./figma/d36fa.svg" alt="" />
      <img className={s.logoRight} src="./figma/a3bd6.svg" alt="" />
    </div>
  );
}
export function Back({ onClick }: { onClick: () => void }) {
  return (
    <button className={s.back} onClick={onClick} aria-label="Volver">
      <ChevronLeft />
    </button>
  );
}
export function Title({
  children,
  back,
}: {
  children: ReactNode;
  back?: () => void;
}) {
  return (
    <header className={s.title}>
      {back && <Back onClick={back} />}
      <Logo />
      <h1>{children}</h1>
    </header>
  );
}
export type Page = "inicio" | "album" | "trades" | "ranking";
export function Navigation({
  page,
  onChange,
  showTrades = false,
  pendingTrades = 0,
}: {
  page: Page;
  onChange: (p: Page) => void;
  showTrades?: boolean;
  pendingTrades?: number;
}) {
  const items = showTrades
    ? ([
        { id: "inicio", label: "Inicio", Icon: House },
        { id: "album", label: "Colección", Icon: Grid2X2 },
        { id: "trades", label: "Intercambios", Icon: ArrowLeftRight },
        { id: "ranking", label: "Ranking", Icon: Trophy },
      ] as const)
    : ([
        { id: "inicio", label: "Inicio", Icon: House },
        { id: "album", label: "Colección", Icon: Grid2X2 },
        { id: "ranking", label: "Ranking", Icon: Trophy },
      ] as const);
  return (
    <nav className={s.nav} aria-label="Navegación principal">
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          aria-current={page === id ? "page" : undefined}
          onClick={() => onChange(id)}
        >
          <Icon size={showTrades ? 24 : 26} />
          {label}
          {id === "trades" && pendingTrades > 0 && (
            <span aria-label={`${pendingTrades} pendientes`} style={{ fontSize: 10, fontWeight: 800, color: '#ffe29a' }}>
              ({pendingTrades})
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
export function EmptyState({
  ranking = false,
  onOpen,
  available,
}: {
  ranking?: boolean;
  onOpen: () => void;
  available: boolean;
}) {
  const artwork = useCollectionArtwork();
  return (
    <section className={s.empty}>
      <img src={artwork.pack} alt="Sobre de cartas" />
      <h2>
        <em>{ranking ? "¡Sé el primero" : "¡Tu colección"}</em>
        <br />
        {ranking ? "en el ranking!" : "comienza aquí!"}
      </h2>
      <p>
        {ranking
          ? "Todavía no hay coleccionistas en la lista."
          : "Tu colección todavía está vacía."}
        <br />
        Abre un sobre y consigue tus primeras cartas.
      </p>
      <Button onClick={onOpen} disabled={!available}>
        {available ? "Abrir sobres" : "Sin sobres por abrir"}
      </Button>
    </section>
  );
}
