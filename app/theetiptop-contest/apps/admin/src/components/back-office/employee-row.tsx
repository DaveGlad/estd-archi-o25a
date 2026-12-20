'use client';

import { useState, useTransition } from 'react';
import { KeyRound, Pencil, UserCheck, UserX } from 'lucide-react';
import type { EmployeeDto, StoreDto } from '@theetiptop-contest/shared';
import { Alert } from '@theetiptop-contest/ui/alert';
import { Badge } from '@theetiptop-contest/ui/badge';
import { Button } from '@theetiptop-contest/ui/button';
import { ConfirmDialog } from '@theetiptop-contest/ui/confirm-dialog';
import { Field } from '@theetiptop-contest/ui/field';
import { Input, Select } from '@theetiptop-contest/ui/input';
import { Td } from '@theetiptop-contest/ui/table';

import {
  desactiverEmploye,
  modifierEmploye,
  reactiverEmploye,
  reinitialiserMotDePasse,
} from '../../app/admin/employes/actions';

/**
 * Une ligne d'employé, avec tout son cycle de vie.
 *
 * WHY A DISABLED EMPLOYEE STAYS IN THE LIST.
 *
 * Every `PrizeRedemption` carries `issuedById` towards the employee who handed the prize
 * over. An administrator settling a dispute six months later has to be able to find out
 * who that person was, so the row stays, greyed, with its status said in words rather than
 * only in colour.
 *
 * WHY EDITING IS INLINE AND DEACTIVATION IS A DIALOG.
 *
 * Correcting a misspelt name is routine and reversible. Cutting someone's access to their
 * working tool is neither: it ends their sessions immediately, and it is the kind of thing
 * that should not happen because a click landed one row off.
 */
export function EmployeeRow({ employee, stores }: { employee: EmployeeDto; stores: StoreDto[] }) {
  const [edition, setEdition] = useState(false);
  const [confirmation, setConfirmation] = useState<'desactiver' | 'motDePasse' | null>(null);
  const [motDePasse, setMotDePasse] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const desactive = employee.disabledAt !== null;

  function enregistrer(donnees: FormData) {
    setErreur(null);
    demarrer(async () => {
      const reponse = await modifierEmploye(employee.id, {
        firstName: String(donnees.get('firstName') ?? '').trim(),
        lastName: String(donnees.get('lastName') ?? '').trim(),
        email: String(donnees.get('email') ?? '').trim(),
        storeId: String(donnees.get('storeId') ?? ''),
      });
      if (reponse.ok) setEdition(false);
      else setErreur(reponse.message);
    });
  }

  function basculerActivation() {
    setConfirmation(null);
    setErreur(null);
    demarrer(async () => {
      const reponse = desactive
        ? await reactiverEmploye(employee.id)
        : await desactiverEmploye(employee.id);
      if (!reponse.ok) setErreur(reponse.message);
    });
  }

  function reposerLeMotDePasse() {
    setConfirmation(null);
    setErreur(null);
    demarrer(async () => {
      const reponse = await reinitialiserMotDePasse(employee.id);
      if (reponse.ok) setMotDePasse(reponse.resultat.motDePasseInitial);
      else setErreur(reponse.message);
    });
  }

  if (edition) {
    return (
      <tr>
        <Td colSpan={5}>
          <form action={enregistrer} className="space-y-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Prénom" htmlFor={`fn-${employee.id}`} required>
                <Input
                  id={`fn-${employee.id}`}
                  name="firstName"
                  defaultValue={employee.firstName}
                  required
                  maxLength={80}
                />
              </Field>
              <Field label="Nom" htmlFor={`ln-${employee.id}`} required>
                <Input
                  id={`ln-${employee.id}`}
                  name="lastName"
                  defaultValue={employee.lastName}
                  required
                  maxLength={80}
                />
              </Field>
            </div>

            <Field label="Adresse de courriel" htmlFor={`em-${employee.id}`} required>
              <Input
                id={`em-${employee.id}`}
                name="email"
                type="email"
                defaultValue={employee.email}
                required
                maxLength={255}
              />
            </Field>

            <Field label="Boutique" htmlFor={`st-${employee.id}`} required>
              <Select
                id={`st-${employee.id}`}
                name="storeId"
                defaultValue={employee.storeId ?? ''}
                required
              >
                <option value="" disabled>
                  Choisissez une boutique
                </option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}, {store.city}
                  </option>
                ))}
              </Select>
            </Field>

            <Alert tone="info">
              Changer l’adresse change <strong>l’identifiant de connexion</strong>. Le mot de
              passe, lui, reste valable.
            </Alert>

            {/* `Alert` porte deja son propre `role`, status ou alert selon le ton : en
                ajouter un ici ferait deux regions live imbriquees pour un seul message. */}
            {erreur ? <Alert tone="error">{erreur}</Alert> : null}

            <div className="flex gap-3">
              <Button type="submit" disabled={enCours}>
                {enCours ? 'Enregistrement…' : 'Enregistrer'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEdition(false)}
                disabled={enCours}
              >
                Annuler
              </Button>
            </div>
          </form>
        </Td>
      </tr>
    );
  }

  return (
    <tr className={desactive ? 'opacity-60' : undefined}>
      <Td>
        {employee.firstName} {employee.lastName}
      </Td>
      <Td>{employee.email}</Td>
      <Td>{employee.storeName ?? 'Aucune'}</Td>
      <Td>
        {/* Le statut est écrit, pas seulement signalé par l'opacité : une ligne plus pâle
            ne se lit ni par un lecteur d'écran ni par quelqu'un qui distingue mal les
            contrastes. */}
        <Badge tone={desactive ? 'danger' : 'success'}>
          {desactive ? 'Désactivé' : 'En service'}
        </Badge>
      </Td>
      <Td>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEdition(true)} disabled={enCours}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Modifier
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setConfirmation('motDePasse')}
            disabled={enCours}
          >
            <KeyRound className="size-3.5" aria-hidden="true" />
            Mot de passe
          </Button>

          {desactive ? (
            <Button size="sm" variant="secondary" onClick={basculerActivation} disabled={enCours}>
              <UserCheck className="size-3.5" aria-hidden="true" />
              Réactiver
            </Button>
          ) : (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setConfirmation('desactiver')}
              disabled={enCours}
            >
              <UserX className="size-3.5" aria-hidden="true" />
              Désactiver
            </Button>
          )}
        </div>

        {motDePasse ? (
          <div className="mt-3 max-w-md space-y-2">
            <Alert tone="warning" title="Notez ce mot de passe maintenant">
              Il ne sera plus affiché après ce rechargement de page, et il n’est stocké nulle
              part en clair. Transmettez-le à {employee.firstName} par un canal autre que le
              courriel, et demandez-lui de le changer à sa première connexion.
              <br />
              <code className="mt-2 inline-block rounded bg-muted px-2 py-1 font-mono text-[15px] select-all">
                {motDePasse}
              </code>
            </Alert>
            <Button size="sm" variant="secondary" onClick={() => setMotDePasse(null)}>
              J’ai noté, masquer
            </Button>
          </div>
        ) : null}

        {erreur ? (
          <div className="mt-3 max-w-md">
            <Alert tone="error">{erreur}</Alert>
          </div>
        ) : null}

        <ConfirmDialog
          ouvert={confirmation === 'desactiver'}
          titre={`Désactiver ${employee.firstName} ${employee.lastName} ?`}
          libelleConfirmer="Désactiver"
          libelleAnnuler="Annuler"
          tonConfirmer="danger"
          enCours={enCours}
          onConfirmer={basculerActivation}
          onAnnuler={() => setConfirmation(null)}
        >
          Le compte ne pourra plus se connecter et <strong>ses sessions en cours seront
          coupées immédiatement</strong>. Il reste dans la liste, et dans chaque remise de
          lot qu’il a effectuée. L’opération se défait.
        </ConfirmDialog>

        <ConfirmDialog
          ouvert={confirmation === 'motDePasse'}
          titre="Réinitialiser le mot de passe ?"
          libelleConfirmer="Réinitialiser"
          libelleAnnuler="Annuler"
          enCours={enCours}
          onConfirmer={reposerLeMotDePasse}
          onAnnuler={() => setConfirmation(null)}
        >
          L’ancien mot de passe cessera de fonctionner et les sessions en cours seront
          coupées. Le nouveau s’affichera <strong>une seule fois</strong> : notez-le avant de
          quitter la page.
        </ConfirmDialog>
      </Td>
    </tr>
  );
}
