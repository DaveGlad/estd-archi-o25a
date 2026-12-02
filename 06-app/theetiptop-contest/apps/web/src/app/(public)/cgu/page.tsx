import type { Metadata } from 'next';
import Link from 'next/link';
import { Container, PageHeader } from '@theetiptop-contest/ui/container';

export const metadata: Metadata = {
  title: "Conditions générales d'utilisation",
  robots: { index: false, follow: true },
};

/**
 * Conditions générales d'utilisation, thirteen articles.
 *
 * Content taken from the validated Figma mock-up, page « Conditions générales
 * d'utilisation », revision of 20 October 2026. It replaces an earlier twelve-article
 * version that had no definitions article and no clause on user-submitted content.
 *
 * Four things were corrected on the way in, and they are corrections to spelling and to
 * one copy-paste accident, never to meaning:
 *
 *   - « restrictions d'age » carries its circumflex here;
 *   - « propriété intelectuelle » takes its second l;
 *   - « modification des GCU » reads CGU, which is the acronym used by every other line
 *     of the document and by the page title;
 *   - article 1 opened with the first sentence of article 2 and ran straight into
 *     « Thé Tip Éditeur : », which is that sentence colliding with the definitions list
 *     that follows it. The duplicate opening is dropped and the definitions are laid out
 *     as the list they are.
 *
 * Nothing else is reworded. A CGU page is a legal document: the wording is the client's,
 * and the only safe liberties are the ones above.
 */
export default function CguPage() {
  return (
    <>
      <PageHeader
        title="Conditions générales d'utilisation"
        intro="Dernière mise à jour : 20 octobre 2026"
      />
      <Container className="py-14">
        <div className="rich-text">
          <h2>Article 1, définitions</h2>
          <p>Dans les présentes conditions générales d&apos;utilisation :</p>
          <ul>
            <li>
              <strong>Éditeur</strong> : la société éditrice du site et organisatrice du
              jeu-concours Thé Tip Top.
            </li>
            <li>
              <strong>Site</strong> : la plateforme web dédiée au jeu-concours Thé Tip
              Top, accessible à l&apos;adresse du projet.
            </li>
            <li>
              <strong>Utilisateur</strong> : toute personne accédant au Site et naviguant
              sur ses pages, qu&apos;elle dispose ou non d&apos;un compte.
            </li>
            <li>
              <strong>Participant</strong> : tout Utilisateur remplissant les conditions
              d&apos;éligibilité et prenant part au jeu-concours.
            </li>
            <li>
              <strong>Compte</strong> : l&apos;espace personnel créé par un Utilisateur
              sur le Site afin de participer au jeu-concours et suivre ses saisies et
              gains.
            </li>
            <li>
              <strong>Code</strong> : l&apos;identifiant unique à dix caractères figurant
              sur un ticket de caisse ou une facture éligible permettant de participer au
              jeu.
            </li>
          </ul>

          <h2>Article 2, objet et restrictions d&apos;âge et géographiques</h2>
          <p>
            Les présentes CGU définissent les modalités d&apos;accès et
            d&apos;utilisation du Site du jeu-concours Thé Tip Top. Toute utilisation du
            Site vaut acceptation sans réserve des présentes CGU. Le règlement complet du
            jeu fait l&apos;objet d&apos;un document distinct, déposé auprès de Maître
            Arnaud Rick, huissier de justice, et{' '}
            <Link href="/jeu-concours/reglement">accessible depuis le Site</Link>. En cas
            de contradiction entre les présentes CGU et le règlement, le règlement prévaut
            pour tout ce qui concerne le déroulement du jeu.
          </p>
          <p>
            L&apos;accès au Site et la création d&apos;un Compte sont réservés aux
            personnes physiques majeures résidant en France métropolitaine. Toute personne
            mineure ou résidant hors de France métropolitaine n&apos;est pas autorisée à
            créer de Compte ni à participer au jeu-concours.
          </p>

          <h2>Article 3, accès au Site et exactitude des informations</h2>
          <p>
            L&apos;accès aux pages d&apos;information, à la présentation des lots et au
            règlement est libre et gratuit. La participation au jeu requiert la création
            d&apos;un Compte. Le Site est accessible en continu, sous réserve des
            interruptions nécessaires à la maintenance ou résultant d&apos;un cas de force
            majeure. Les frais de connexion et d&apos;équipement restent à la charge de
            l&apos;Utilisateur.
          </p>
          <p>
            L&apos;Éditeur met en œuvre les moyens raisonnables pour assurer
            l&apos;exactitude, la clarté et la mise à jour des informations publiées sur
            le Site, sans toutefois pouvoir garantir l&apos;absence totale d&apos;erreur
            matérielle ou d&apos;omission. De son côté, l&apos;Utilisateur s&apos;engage à
            fournir des informations exactes, sincères et complètes lors de son
            inscription, de la saisie de ses codes et de la réclamation d&apos;un lot, et
            à les maintenir à jour.
          </p>

          <h2>Article 4, création et gestion du Compte</h2>
          <p>
            La création d&apos;un Compte s&apos;effectue par formulaire ou par
            l&apos;intermédiaire d&apos;un compte Google ou Facebook.{' '}
            <strong>Un Utilisateur ne peut détenir qu&apos;un seul Compte.</strong> La
            création de plusieurs Comptes par une même personne entraîne leur suppression
            et l&apos;annulation des participations correspondantes.
          </p>
          <p>
            L&apos;Utilisateur est seul responsable de la confidentialité de ses
            identifiants de connexion et de toute activité effectuée depuis son Compte. Il
            peut modifier ses informations personnelles depuis son espace ou demander la
            modification ou la suppression de son Compte via les fonctionnalités prévues
            ou en contactant l&apos;Éditeur. L&apos;Éditeur se réserve le droit de
            suspendre ou de supprimer un Compte en cas de non-respect des présentes CGU,
            de fraude, d&apos;inexactitude manifeste des informations fournies ou
            d&apos;utilisation non conforme du Site.
          </p>

          <h2>Article 5, participation au jeu</h2>
          <p>
            La participation s&apos;effectue par la saisie d&apos;un Code à dix caractères
            figurant sur un ticket de caisse ou une facture d&apos;un montant supérieur à
            49 € émis dans une boutique Thé Tip Top pendant la période du jeu.
          </p>
          <ul>
            <li>Chaque Code ne peut être utilisé qu&apos;une seule fois.</li>
            <li>
              Un Utilisateur peut saisir autant de Codes qu&apos;il détient de tickets
              éligibles.
            </li>
            <li>
              Le lot associé à chaque Code est déterminé avant l&apos;ouverture du jeu et
              ne dépend ni du moment de la saisie ni de l&apos;identité du Participant.
            </li>
          </ul>

          <h2>Article 6, attribution et remise des lots</h2>
          <p>
            Le lot gagné est affiché immédiatement après la saisie du Code et confirmé par
            courriel. Le Participant dispose de la période du jeu, puis de trente jours
            suivant sa clôture, pour réclamer son lot. Passé ce délai, le lot est perdu
            sans possibilité de recours ni de compensation.
          </p>
          <p>
            Les lots sont retirés en boutique ou en ligne. Ils ne peuvent être ni
            échangés, ni repris, ni faire l&apos;objet d&apos;une contrepartie financière.
          </p>
          <p>
            Le tirage au sort du gros lot est effectué à l&apos;issue du jeu, sous le
            contrôle de l&apos;huissier dépositaire du règlement.{' '}
            <strong>
              Le nombre de participations d&apos;un Utilisateur n&apos;augmente pas ses
              chances d&apos;être tiré au sort.
            </strong>
          </p>

          <h2>Article 7, comportement et contenus des Utilisateurs</h2>
          <p>
            L&apos;Utilisateur s&apos;engage à adopter un comportement loyal et conforme
            aux lois et règlements en vigueur. Il lui est notamment interdit de perturber
            le fonctionnement du Site, de tenter d&apos;accéder à des parties non
            publiques, d&apos;extraire massivement des données (scraping) ou d&apos;utiliser
            le Site à des fins frauduleuses ou illicites.
          </p>
          <p>
            Lorsque l&apos;Utilisateur saisit, publie ou transmet des informations,
            identifiants, messages ou tout autre contenu sur le Site, il garantit que ces
            éléments sont licites, exacts et ne portent atteinte ni aux droits de tiers
            (propriété intellectuelle, droit à l&apos;image, vie privée, diffamation) ni à
            l&apos;ordre public. L&apos;Utilisateur reste seul responsable des contenus
            qu&apos;il soumet.
          </p>
          <p>
            L&apos;Éditeur se réserve le droit de contrôler, refuser, masquer ou
            supprimer, sans préavis ni indemnité, tout contenu ou Compte contrevenant aux
            présentes CGU ou à la loi.
          </p>

          <h2>Article 8, données personnelles</h2>
          <p>
            Le traitement des données personnelles est décrit dans la{' '}
            <Link href="/confidentialite">politique de confidentialité</Link>, qui fait
            partie intégrante des présentes CGU.
          </p>

          <h2>Article 9, propriété intellectuelle</h2>
          <p>
            Les contenus du Site (textes, charte graphique, logos, visuels, structure,
            bases de données) sont protégés au titre de la propriété intellectuelle. Toute
            reproduction, représentation, adaptation ou exploitation non autorisée est
            interdite, dans les conditions rappelées dans les{' '}
            <Link href="/mentions-legales">mentions légales</Link>.
          </p>

          <h2>Article 10, responsabilité</h2>
          <p>
            L&apos;Éditeur met en œuvre les moyens raisonnables pour assurer
            l&apos;exactitude des informations publiées et la disponibilité du Site, sans
            garantie d&apos;absence totale d&apos;erreur ou d&apos;interruption. Sa
            responsabilité ne saurait être engagée en cas de dommage résultant d&apos;une
            utilisation non conforme du Site, d&apos;une inexactitude imputable à
            l&apos;Utilisateur, d&apos;une défaillance du réseau ou de l&apos;équipement
            de l&apos;Utilisateur, ou d&apos;un cas de force majeure.
          </p>

          <h2>Article 11, liens externes</h2>
          <p>
            Le Site peut contenir des liens vers des sites tiers, notamment vers les
            réseaux sociaux de la marque. L&apos;Éditeur n&apos;exerce aucun contrôle sur
            ces sites et décline toute responsabilité quant à leur contenu ou leur
            fonctionnement.
          </p>

          <h2>Article 12, modification des CGU</h2>
          <p>
            L&apos;Éditeur se réserve le droit de modifier les présentes CGU à tout
            moment. La version applicable est celle en vigueur au moment de
            l&apos;utilisation du Site. Les modifications ne peuvent en aucun cas affecter
            les règles du jeu telles que déposées chez l&apos;huissier.
          </p>

          <h2>Article 13, droit applicable et litiges</h2>
          <p>
            Les présentes CGU sont soumises au droit français. En cas de litige,
            l&apos;Utilisateur peut adresser une réclamation à l&apos;Éditeur. À défaut de
            résolution amiable, il peut recourir gratuitement à un médiateur de la
            consommation. À défaut d&apos;accord, les tribunaux français sont compétents.
          </p>
        </div>
      </Container>
    </>
  );
}
