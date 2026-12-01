/*
 * The only script on the site, and it is deliberately small.
 *
 * Everything here is an enhancement: the three pages are readable, navigable and
 * submittable with JavaScript switched off. The contact form degrades to the mailto link
 * at the bottom of the page, which is stated on the page itself rather than left to the
 * visitor to discover.
 *
 * No build step beyond minification, no framework, no polyfill. A brochure site that ships
 * 90 ko of runtime to show three pages of text is the shape of waste this pipeline exists
 * to measure.
 */

(function () {
  'use strict';

  /** Where the form posts. A function of the host, so dev and production need no rebuild. */
  var ENDPOINT = '/api/contact';

  /** Fields whose validity is reported to assistive technology once touched. */
  var CHAMPS_SURVEILLES = ['nom', 'courriel', 'message', 'consentement'];

  /**
   * Marks the current page in the navigation.
   *
   * Done here rather than by hand in each file: three copies of a nav drift, and the one
   * that drifts is always the page nobody opens.
   */
  function marquerPageCourante() {
    var courant = window.location.pathname.split('/').pop() || 'index.html';
    var liens = document.querySelectorAll('.nav-liens a, .pied nav a');

    Array.prototype.forEach.call(liens, function (lien) {
      var cible = lien.getAttribute('href') || '';
      if (cible.split('#')[0] === courant) {
        lien.setAttribute('aria-current', 'page');
      }
    });
  }

  /**
   * Reports a field as invalid only after the visitor has left it.
   *
   * `aria-invalid` applied while someone is still typing reads an error aloud on the second
   * keystroke of a correct entry, which is worse than no validation at all.
   */
  function surveillerChamps(formulaire) {
    CHAMPS_SURVEILLES.forEach(function (nom) {
      var champ = formulaire.elements[nom];
      if (!champ) return;

      champ.addEventListener('blur', function () {
        champ.setAttribute('aria-invalid', champ.checkValidity() ? 'false' : 'true');
      });

      champ.addEventListener('input', function () {
        if (champ.checkValidity()) champ.setAttribute('aria-invalid', 'false');
      });
    });
  }

  function afficher(statut, texte, etat) {
    statut.textContent = texte;
    statut.setAttribute('data-etat', etat);
  }

  function brancherFormulaire() {
    var formulaire = document.getElementById('formulaire-contact');
    if (!formulaire) return;

    var statut = document.getElementById('statut-formulaire');
    var bouton = formulaire.querySelector('button[type="submit"]');

    surveillerChamps(formulaire);

    formulaire.addEventListener('submit', function (evenement) {
      evenement.preventDefault();

      if (!formulaire.checkValidity()) {
        afficher(statut, 'Il manque une information, les champs concernes sont signales.', 'erreur');
        // Focus goes to the first offender, so a keyboard user is not left hunting for it.
        var premier = formulaire.querySelector(':invalid');
        if (premier) {
          premier.setAttribute('aria-invalid', 'true');
          premier.focus();
        }
        return;
      }

      // Double submission is the most common way a contact form sends the same message
      // three times: a slow network, and someone who clicks again because nothing moved.
      bouton.disabled = true;
      afficher(statut, 'Envoi en cours.', 'attente');

      var donnees = new FormData(formulaire);

      fetch(ENDPOINT, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: donnees,
      })
        .then(function (reponse) {
          if (!reponse.ok) throw new Error('HTTP ' + reponse.status);
          formulaire.reset();
          afficher(statut, 'Message envoye. Nous repondons sous deux jours ouvres.', 'succes');
        })
        .catch(function () {
          // The visitor is told what to do instead, not that something went wrong.
          afficher(
            statut,
            "L'envoi a echoue. Ecrivez nous directement a bonjour@furious-ducks.fr.",
            'erreur',
          );
        })
        .finally(function () {
          bouton.disabled = false;
        });
    });
  }

  /**
   * Smooth in-page scrolling without hijacking the anchor.
   *
   * The href stays a real link, so it works without this script, opens in a new tab on a
   * middle click, and still writes the fragment into the address bar. The handler only
   * replaces the jump with a scroll, and only when the visitor has not asked the system to
   * reduce motion.
   */
  function adoucirLesAncres() {
    var reduit = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduit.matches) return;

    var ancres = document.querySelectorAll('a[href^="#"]:not(.saut)');

    Array.prototype.forEach.call(ancres, function (ancre) {
      ancre.addEventListener('click', function (evenement) {
        var cible = document.querySelector(ancre.getAttribute('href'));
        if (!cible) return;

        evenement.preventDefault();
        cible.scrollIntoView({ behavior: 'smooth', block: 'start' });

        // The fragment is still written, otherwise the address cannot be shared, and
        // `replaceState` keeps the back button meaning what the visitor expects.
        window.history.replaceState(null, '', ancre.getAttribute('href'));

        // Scrolling alone does not move the keyboard focus, so a keyboard user would land
        // back at the top of the document on the next Tab.
        cible.setAttribute('tabindex', '-1');
        cible.focus({ preventScroll: true });
      });
    });
  }

  function demarrer() {
    marquerPageCourante();
    brancherFormulaire();
    adoucirLesAncres();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', demarrer);
  } else {
    demarrer();
  }
})();
