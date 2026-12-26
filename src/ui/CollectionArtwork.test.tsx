// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { CollectionArtworkContext } from './CollectionArtwork';
import { Logo, EmptyState } from './Components';
import { CollectionSummary } from './CollectionSummary';
import { SwipeToOpen } from './SwipeToOpen';
import { CardTile } from './CardTile';
import { createFixture } from '../data/fixtures';

it('switches all shared card emblems and both tearing layers with the collection, preserving family artwork', () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  const root = createRoot(host);
  const render = (id: string) => act(() => root.render(
    <CollectionArtworkContext.Provider value={id}>
      <Logo />
      <CollectionSummary unique={0} capacity={100} ownedTotal={0} rank={0} />
      <EmptyState available onOpen={() => {}} />
      <SwipeToOpen disabled={false} onOpen={async () => true} />
      <CardTile card={createFixture().cards[0]} quantity={0} onOpen={() => {}} />
    </CollectionArtworkContext.Provider>
  ));
  try {
    render('naviweed');
    expect(host.querySelectorAll('img[src="./figma/naviweed-39744.svg"]')).toHaveLength(2);
    expect(host.querySelector('img[src="./figma/naviweed-decb2.svg"]')).not.toBeNull();
    expect(host.querySelectorAll('img[src="./cards/optimized/sobre-naviweed.webp"]')).toHaveLength(3);
    render('familia-2026');
    expect(host.querySelectorAll('img[src="./figma/39744.svg"]')).toHaveLength(2);
    expect(host.querySelector('img[src="./figma/decb2.svg"]')).not.toBeNull();
    expect(host.querySelectorAll('img[src="./cards/optimized/sobre.webp"]')).toHaveLength(3);
    expect(host.querySelector('img[src*="naviweed"]')).toBeNull();
  } finally { act(() => root.unmount()); }
});
