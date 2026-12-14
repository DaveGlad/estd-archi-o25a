import { ImageResponse } from 'next/og';

import { MARQUE_PARTAGE } from './marque-partage';

export const alt =
  'Le Grand Jeu Thé Tip Top, 100 % des tickets sont gagnants';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';



/**
 * Social sharing image, generated on the fly in the brand colours.
 *
 * Generated rather than a static asset: a hand-made PNG would be a second place to update
 * every time the contest dates or the brand change, and the one that silently goes stale.
 */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#fcfaf4',
          padding: 72,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <img
            width={184}
            height={80}
            alt=""
            src={`data:image/png;base64,${MARQUE_PARTAGE}`}
          />
          <div
            style={{
              fontSize: 30,
              color: '#18221b',
              fontWeight: 600,
              letterSpacing: 3,
            }}
          >
            THÉ TIP TOP
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 76, color: '#18221b', lineHeight: 1.05 }}>
            100 % des tickets
          </div>
          <div style={{ fontSize: 76, color: '#18221b', lineHeight: 1.05 }}>
            sont gagnants.
          </div>
          <div style={{ fontSize: 76, color: '#7f4a00', lineHeight: 1.05 }}>
            Le vôtre aussi.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            fontSize: 26,
            color: '#5b675e',
          }}
        >
          <div style={{ display: 'flex' }}>
            Ouverture de notre 10ᵉ boutique à Nice
          </div>
          <div style={{ display: 'flex' }}>500 000 codes en jeu</div>
        </div>
      </div>
    ),
    size
  );
}
