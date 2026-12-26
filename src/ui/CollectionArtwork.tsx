import { createContext, useContext } from 'react';

export const CollectionArtworkContext = createContext<string | undefined>(undefined);

export function collectionArtwork(collectionId?: string) {
  const naviweed = collectionId === 'naviweed';
  return {
    label: naviweed ? 'Naviweed' : 'Cartas de la Familia',
    logo: `./figma/${naviweed ? 'naviweed-' : ''}39744.svg`,
    summary: `./figma/${naviweed ? 'naviweed-' : ''}decb2.svg`,
    pack: `./cards/optimized/${naviweed ? 'sobre-naviweed' : 'sobre'}.webp`,
  };
}

export function useCollectionArtwork() {
  return collectionArtwork(useContext(CollectionArtworkContext));
}
