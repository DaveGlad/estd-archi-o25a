import type { CSSProperties } from 'react';
import { ArrowRight, Leaf, MapPin } from 'lucide-react';
import { ButtonLink } from '@theetiptop-contest/ui/button';
import { Badge } from '@theetiptop-contest/ui/badge';
import { Card, CardInteractive } from '@theetiptop-contest/ui/card';
import {
  Container,
  Eyebrow,
  SectionHeader,
} from '@theetiptop-contest/ui/container';
import {
  Grain,
  LeafOrnament,
  SteamOrnament,
} from '@theetiptop-contest/ui/ornaments';
import {
  JsonLd,
  organizationJsonLd,
  websiteJsonLd,
} from '../../components/seo/json-ld';
import { PrizeThumbnail } from '../../components/prizes/prize-thumbnail';
import {
  getContest,
  getGrandPrize,
  getStores,
  getTicketPrizes,
} from '@theetiptop-contest/api-client/server';
import {
  daysUntil,
  formatCount,
  formatDate,
  formatPrice,
} from '@theetiptop-contest/ui/utils';

const steps = [
  {
    title: 'Achetez en boutique',
    text: 'Tout ticket de caisse ou facture de plus de 49 € porte un code à dix caractères, imprimé sous le montant total.',
  },
  {
    title: 'Saisissez votre code',
    text: 'Créez votre compte en quelques secondes, par formulaire ou en un clic, puis entrez le code de votre ticket.',
  },
  {
    title: 'Récupérez votre lot',
    text: 'En boutique ou en ligne, jusqu’à trente jours après la clôture du jeu. Aucun achat supplémentaire.',
  },
];

export default async function HomePage() {
  // Four independent reads, fetched concurrently: awaiting them in sequence would make the
  // home page's time-to-first-byte their sum, and this is the page a crawler sees first.
  const [contest, ticketPrizes, grandPrize, stores] = await Promise.all([
    getContest(),
    getTicketPrizes(),
    getGrandPrize(),
    getStores(),
  ]);

  // LE COMPTE A REBOURS SUIT LA DATE QUI LIMITE REELLEMENT LE VISITEUR.
  //
  // `endsAt` ferme la CAISSE, pas le jeu. Un code se joue jusqu'a `claimDeadline`, trente
  // jours plus tard : c'est la fenetre que `peutJouer` ouvre dans contest-rules, et que
  // l'API resume dans `isPlayable`. Compter jusqu'a `endsAt` affichait donc "-14" sur la
  // page d'accueil publique le 17 decembre, alors que le jeu etait toujours ouvert et que
  // 497 960 codes restaient jouables.
  //
  // Tant que la caisse distribue, l'echeance utile est `endsAt` : au-dela, le visiteur
  // n'obtiendra plus de code. Ensuite c'est `claimDeadline`, derniere date a laquelle le
  // code qu'il detient deja vaut encore un lot.
  //
  // Les drapeaux viennent de l'API et non d'une comparaison de dates ici : le serveur fait
  // autorite sur l'heure, et deux implementations de la meme fenetre finiraient par
  // diverger. `Math.max` est la ceinture de securite -- une fois le jeu clos pour de bon,
  // la page affiche 0 et jamais un nombre negatif.
  const echeance = contest.isOpen ? contest.endsAt : contest.claimDeadline;
  const daysLeft = Math.max(0, daysUntil(echeance));
  const libelleJours = contest.isOpen ? 'Jours restants' : 'Jours pour jouer';
  const newStore = stores.find((store) => store.isNew);

  return (
    <>
      <JsonLd data={organizationJsonLd} />
      <JsonLd data={websiteJsonLd} />

      {/* Héros */}
      <section className="relative isolate overflow-hidden border-b border-border bg-surface">
        <Grain />
        <LeafOrnament className="pointer-events-none absolute -top-20 -right-28 hidden h-[520px] w-[420px] lg:block" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-44 left-1/2 h-96 w-[54rem] -translate-x-1/2 rounded-full bg-accent/8 blur-3xl"
        />

        <Container className="relative grid gap-14 py-16 sm:py-24 lg:grid-cols-[1.12fr_1fr] lg:items-center lg:py-28">
          {/*
            `entree` plays once on load, because this block is on screen before the first
            scroll: a scroll-driven reveal would already be past its range and the hero
            would simply appear. The `--i` on each child carries the stagger.
          */}
          <div className="entree">
            <Badge tone="accent" style={{ '--i': 0 } as CSSProperties}>
              <Leaf className="size-3.5" aria-hidden="true" />
              Ouverture de notre dixième boutique · {newStore?.city}
            </Badge>

            <h1
              style={{ '--i': 1 } as CSSProperties}
              className="mt-6 font-serif text-[clamp(2.75rem,1.5rem+4.4vw,4.25rem)] leading-[0.98] tracking-[-0.03em]"
            >
              100 % des tickets
              <br />
              sont gagnants.
              <span className="block text-accent-strong">Le vôtre aussi.</span>
            </h1>

            <p
              style={{ '--i': 2 } as CSSProperties}
              className="mt-6 max-w-[46ch] text-[19px] leading-[1.55] text-fg-muted"
            >
              Pour fêter notre arrivée à {newStore?.city}, chaque ticket de caisse de
              plus de {formatPrice(contest.minimumPurchaseCents)} porte un code
              gagnant. Infuseur, boîte de thé, coffret découverte, et une année de
              thé à gagner au tirage au sort.
            </p>

            <div
              style={{ '--i': 3 } as CSSProperties}
              className="mt-9 flex flex-wrap gap-3"
            >
              {/* `data-cta` plutot qu'un onClick : cette page est un composant SERVEUR,
                  et la convertir en composant client pour compter un clic coûterait le
                  rendu statique de l'accueil. Le composant Analytics ecoute les clics au
                  niveau du document et remonte au plus proche `[data-cta]`. */}
              <span data-cta="accueil-saisir-code">
                <ButtonLink href="/participer" size="lg" className="pression">
                  Saisir mon code
                  <ArrowRight
                    className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </ButtonLink>
              </span>
              <ButtonLink
                href="/jeu-concours/lots"
                size="lg"
                variant="secondary"
                className="pression"
              >
                Voir les lots
              </ButtonLink>
            </div>

            <dl
              style={{ '--i': 4 } as CSSProperties}
              className="mt-12 grid max-w-lg grid-cols-3 gap-8 border-t border-border pt-7"
            >
              {[
                { label: libelleJours, value: String(daysLeft) },
                {
                  label: 'Codes en jeu',
                  value: formatCount(contest.plannedCodeCount),
                },
                { label: 'Boutiques', value: String(stores.length) },
              ].map((item) => (
                <div key={item.label}>
                  <dt className="text-[11px] leading-none font-semibold tracking-[0.1em] text-fg-muted uppercase">
                    {item.label}
                  </dt>
                  <dd className="mt-2.5 font-serif text-[28px] leading-none tracking-[-0.02em] tabular-nums">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Carte du gros lot */}
          <Card
            className="entree-bloc overflow-hidden"
            style={{ '--i': 5 } as CSSProperties}
          >
            <div className="relative overflow-hidden bg-primary px-7 py-8 text-primary-fg">
              <SteamOrnament className="pointer-events-none absolute -top-3 right-5 h-24 w-32 text-primary-fg" />
              <p className="relative text-[11px] leading-none font-semibold tracking-[0.13em] uppercase opacity-80">
                Le gros lot
              </p>
              <p className="relative mt-3 font-serif text-[32px] leading-[1.05] tracking-[-0.02em]">
                {grandPrize.label}
              </p>
              <p className="relative mt-2 text-[15px] opacity-85">
                D&apos;une valeur de {formatPrice(grandPrize.valueCents)}
              </p>
            </div>

            <div className="space-y-5 px-7 py-6">
              <p className="text-[15.5px] leading-[1.6] text-fg-muted">
                {grandPrize.description}
              </p>
              <ul className="space-y-3 border-t border-border pt-5 text-[15px] leading-[1.5]">
                {[
                  `Tirage au sort le ${formatDate(contest.endsAt)}, sous le contrôle de ${contest.bailiffName}.`,
                  'Une seule chance par participant, quel que soit le nombre de codes joués.',
                  `Règlement déposé le ${formatDate(contest.rulesFiledAt ?? contest.startsAt)}.`,
                ].map((line) => (
                  <li key={line} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-[9px] block size-1 shrink-0 rounded-full bg-accent-strong"
                    />
                    <span className="text-fg-muted">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        </Container>
      </section>

      {/* Comment participer */}
      <section aria-labelledby="comment-participer">
        <Container className="py-20 sm:py-24">
          <SectionHeader
            className="reveal"
            id="comment-participer"
            eyebrow="Mode d'emploi"
            title="Comment participer"
            intro="Trois étapes, deux minutes, et aucun achat supplémentaire."
          />

          <ol className="mt-12 grid gap-px overflow-hidden rounded-[14px] border border-border bg-border md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="reveal bg-surface p-7">
                <span
                  aria-hidden="true"
                  className="font-serif text-[40px] leading-none tracking-[-0.03em] text-accent-strong/30"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-4 text-[19px] leading-[1.3] font-semibold tracking-[-0.01em]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-[15.5px] leading-[1.6] text-fg-muted">
                  {step.text}
                </p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Les lots */}
      <section aria-labelledby="les-lots" className="border-y border-border bg-surface">
        <Container className="py-20 sm:py-24">
          <SectionHeader
            className="reveal"
            id="les-lots"
            eyebrow="La dotation"
            title="Les lots à gagner"
            intro={`Cinq lots, répartis sur les ${formatCount(contest.plannedCodeCount)} codes du jeu.`}
            action={
              <ButtonLink href="/jeu-concours/lots" variant="secondary">
                Tout voir
              </ButtonLink>
            }
          />

          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {ticketPrizes.map((prize) => (
              <li key={prize.id} className="reveal pt-12">
                {/*
                  The photograph straddles the top edge of the card, half in and half
                  out. It is why the list item carries top padding: without it the first
                  row of cards would be clipped by the section above.
                */}
                <CardInteractive className="relative flex h-full flex-col px-6 pt-14 pb-6">
                  {/*
                    Centred, and the card opens with `pt-14` rather than `p-6`. Laid out
                    at the left edge with the usual padding, the photograph sat straight
                    on top of the percentage and hid the one figure the card exists to
                    show.
                  */}
                  <span className="medaillon pointer-events-none absolute -top-12 left-1/2 block -translate-x-1/2">
                    <PrizeThumbnail rank={prize.rank} />
                  </span>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="font-serif text-[30px] leading-none tracking-[-0.02em] text-accent-strong">
                      {prize.targetPercentage}
                      <span className="text-[16px]"> %</span>
                    </span>
                    <span className="text-[13px] text-fg-muted tabular-nums">
                      {formatPrice(prize.valueCents)}
                    </span>
                  </div>

                  <h3 className="mt-5 font-serif text-[21px] leading-[1.25] tracking-[-0.015em]">
                    {prize.label}
                  </h3>
                  <p className="mt-2.5 text-[15px] leading-[1.55] text-fg-muted">
                    {prize.description}
                  </p>
                </CardInteractive>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Les boutiques */}
      <section aria-labelledby="nos-boutiques">
        <Container className="py-20 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <Eyebrow className="mb-3">La maison</Eyebrow>
              <h2
                id="nos-boutiques"
                className="font-serif text-[clamp(1.6rem,1.2rem+1.4vw,2.125rem)] leading-[1.15] tracking-[-0.02em]"
              >
                Dix boutiques,
                <br />
                une même exigence
              </h2>
              <p className="mt-4 max-w-[46ch] text-[16.5px] leading-[1.6] text-fg-muted">
                Nos thés sont bio et assemblés à la main dans notre atelier. Depuis
                notre première boutique parisienne jusqu&apos;à celle de{' '}
                {newStore?.city}, nous ne vendons que ce dont nous connaissons
                l&apos;origine.
              </p>
              <ButtonLink href="/boutiques" variant="secondary" className="mt-7">
                <MapPin className="size-4" aria-hidden="true" />
                Trouver une boutique
              </ButtonLink>
            </div>

            <ul className="grid gap-px overflow-hidden rounded-[14px] border border-border bg-border sm:grid-cols-2">
              {stores.slice(0, 6).map((store) => (
                <li key={store.id} className="bg-surface px-5 py-4">
                  <p className="text-[15.5px] leading-[1.35] font-medium">
                    {store.name}
                  </p>
                  <p className="mt-1 text-[13.5px] leading-[1.4] text-fg-muted tabular-nums">
                    {store.postalCode} {store.city}
                  </p>
                  {store.isNew && (
                    <Badge tone="success" className="mt-3">
                      Nouvelle
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>
    </>
  );
}
