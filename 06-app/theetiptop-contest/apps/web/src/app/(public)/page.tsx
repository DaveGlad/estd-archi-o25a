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

  const daysLeft = daysUntil(contest.endsAt);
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
          <div>
            <Badge tone="accent">
              <Leaf className="size-3.5" aria-hidden="true" />
              Ouverture de notre dixième boutique · {newStore?.city}
            </Badge>

            <h1 className="mt-6 font-serif text-[clamp(2.75rem,1.5rem+4.4vw,4.25rem)] leading-[0.98] tracking-[-0.03em]">
              100 % des tickets
              <br />
              sont gagnants.
              <span className="block text-accent-strong">Le vôtre aussi.</span>
            </h1>

            <p className="mt-6 max-w-[46ch] text-[19px] leading-[1.55] text-fg-muted">
              Pour fêter notre arrivée à {newStore?.city}, chaque ticket de caisse de
              plus de {formatPrice(contest.minimumPurchaseCents)} porte un code
              gagnant. Infuseur, boîte de thé, coffret découverte, et une année de
              thé à gagner au tirage au sort.
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <ButtonLink href="/participer" size="lg">
                Saisir mon code
                <ArrowRight
                  className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </ButtonLink>
              <ButtonLink href="/jeu-concours/lots" size="lg" variant="secondary">
                Voir les lots
              </ButtonLink>
            </div>

            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-8 border-t border-border pt-7">
              {[
                { label: 'Jours restants', value: String(daysLeft) },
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
          <Card className="overflow-hidden">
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
            id="comment-participer"
            eyebrow="Mode d'emploi"
            title="Comment participer"
            intro="Trois étapes, deux minutes, et aucun achat supplémentaire."
          />

          <ol className="mt-12 grid gap-px overflow-hidden rounded-[14px] border border-border bg-border md:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.title} className="bg-surface p-7">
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

          {/*
            La photographie de la dotation.
            =============================

            Présentée en carré et non recadrée en bandeau. La composition est carrée, le
            coffret occupe le haut du cadre et les cinq thés le bas : un recadrage large
            couperait l'un ou l'autre. Un visuel tronqué sur la page d'accueil est le
            premier défaut qu'un visiteur voit, et le dernier qu'une équipe remarque.

            Trois formats dans l'ordre où un navigateur doit les préférer, produits par
            `tools/build-images.mjs`. L'AVIF pèse 18 ko contre 2,4 Mo pour l'original.

            `loading="lazy"` parce que ce bloc est sous la ligne de flottaison : il ne doit
            pas retarder le rendu du héros, qui est ce que le visiteur juge.

            Une seule photographie ici, et c'est délibéré. Les cinq lots n'en ont pas
            chacun une : deux des visuels fournis portent encore la marque d'un concurrent,
            et l'infuseur, qui représente 60 % des tickets, n'a aucune image. Illustrer
            deux cartes sur cinq donnerait une grille qui a l'air cassée.
          */}
          <figure className="mt-12 grid items-center gap-10 lg:grid-cols-[minmax(0,560px)_1fr]">
            <picture>
              <source
                type="image/avif"
                srcSet="/produits/coffret-decouverte-cinq-thes-560.avif 560w, /produits/coffret-decouverte-cinq-thes-1120.avif 1120w"
                sizes="(min-width: 1024px) 560px, 100vw"
              />
              <source
                type="image/webp"
                srcSet="/produits/coffret-decouverte-cinq-thes-560.webp 560w, /produits/coffret-decouverte-cinq-thes-1120.webp 1120w"
                sizes="(min-width: 1024px) 560px, 100vw"
              />
              <img
                src="/produits/coffret-decouverte-cinq-thes-560.jpg"
                srcSet="/produits/coffret-decouverte-cinq-thes-560.jpg 560w, /produits/coffret-decouverte-cinq-thes-1120.jpg 1120w"
                sizes="(min-width: 1024px) 560px, 100vw"
                width={560}
                height={560}
                loading="lazy"
                decoding="async"
                alt="Le coffret Collection Découverte posé devant ses cinq thés : Thé des Cimes, Earl Grey Impérial, Infusion du Verger, Thé Noir Mystique et Cassis Menthe."
                className="w-full rounded-xl border border-border"
              />
            </picture>

            <figcaption className="text-[17px] leading-[1.6] text-fg-muted">
              <Eyebrow>Le coffret découverte</Eyebrow>
              <p className="mt-4 max-w-[48ch]">
                Cinq thés et infusions choisis dans nos mélanges maison, présentés dans un
                coffret en bois. C&apos;est l&apos;un des deux coffrets du jeu, et il est
                attribué à 6 % des codes, soit trente mille gagnants.
              </p>
              <p className="mt-4 max-w-[48ch]">
                Tous nos thés sont assemblés à la main dans notre atelier, et certifiés
                issus de l&apos;agriculture biologique.
              </p>
            </figcaption>
          </figure>

          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {ticketPrizes.map((prize) => (
              <li key={prize.id}>
                <CardInteractive className="flex h-full flex-col p-6">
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
