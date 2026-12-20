'use client';

import { useState, useTransition } from 'react';
import { UserPlus } from 'lucide-react';
import type { CreateEmployeeResult, EmployeeDto, StoreDto } from '@theetiptop-contest/shared';
import { Alert } from '@theetiptop-contest/ui/alert';
import { Button } from '@theetiptop-contest/ui/button';
import { Card, CardBody, CardHeader, CardTitle } from '@theetiptop-contest/ui/card';
import { Field } from '@theetiptop-contest/ui/field';
import { Input, Select } from '@theetiptop-contest/ui/input';

import { creerEmploye } from '../../app/admin/employes/actions';

/**
 * Création d'un employé, et affichage unique de son mot de passe.
 *
 * WHY THE PASSWORD PANEL REPLACES THE FORM INSTEAD OF SITTING BESIDE IT.
 *
 * It is shown once and never again: Better Auth keeps only the hash, and no endpoint
 * returns it. An administrator who navigates away before copying it has to reset the
 * account. Taking over the whole card makes that impossible to miss, where a line under
 * the form would be read after the page had already been left.
 *
 * WHY THE FORM IS NOT RESET ON SUCCESS.
 *
 * The usual reflex is to clear the fields. Here it would wipe the name of the person whose
 * password is on screen, and an administrator creating three employees in a row would lose
 * track of which credentials belong to whom.
 */
export function EmployeeForm({ stores }: { stores: StoreDto[] }) {
  const [resultat, setResultat] = useState<CreateEmployeeResult | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function soumettre(donnees: FormData) {
    setErreur(null);
    demarrer(async () => {
      const reponse = await creerEmploye({
        email: String(donnees.get('email') ?? '').trim(),
        firstName: String(donnees.get('firstName') ?? '').trim(),
        lastName: String(donnees.get('lastName') ?? '').trim(),
        storeId: String(donnees.get('storeId') ?? ''),
      });

      if (reponse.ok) setResultat(reponse.resultat);
      else setErreur(reponse.message);
    });
  }

  if (resultat) {
    return <PanneauMotDePasse resultat={resultat} onTermine={() => setResultat(null)} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ajouter un employé</CardTitle>
      </CardHeader>
      <CardBody>
        <form action={soumettre} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Prénom" htmlFor="firstName" required>
              <Input id="firstName" name="firstName" required maxLength={80} />
            </Field>
            <Field label="Nom" htmlFor="lastName" required>
              <Input id="lastName" name="lastName" required maxLength={80} />
            </Field>
          </div>

          <Field label="Adresse de courriel" htmlFor="email" required>
            <Input id="email" name="email" type="email" required maxLength={255} />
          </Field>

          <Field label="Boutique de rattachement" htmlFor="storeId" required>
            <Select id="storeId" name="storeId" required defaultValue="">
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

          {/* Pas de `role` ajoute autour : `Alert` porte deja le sien, et deux regions
              live imbriquees font annoncer le message deux fois. */}
          {erreur ? <Alert tone="error">{erreur}</Alert> : null}

          <Alert tone="info">
            Le mot de passe est généré par le serveur et s’affichera <strong>une seule
            fois</strong> après la création. Notez-le avant de quitter la page : il n’est
            récupérable par aucun moyen.
          </Alert>

          <Button type="submit" size="lg" disabled={enCours}>
            <UserPlus className="size-4" aria-hidden="true" />
            {enCours ? 'Création…' : 'Créer le compte'}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function PanneauMotDePasse({
  resultat,
  onTermine,
}: {
  resultat: CreateEmployeeResult;
  onTermine: () => void;
}) {
  const { employee, motDePasseInitial } = resultat;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Compte créé</CardTitle>
      </CardHeader>
      <CardBody className="space-y-5">
        <Alert tone="warning">
          Ce mot de passe ne sera <strong>plus jamais affiché</strong>. Transmettez-le à{' '}
          {employee.firstName} avant de quitter cette page.
        </Alert>

        <dl className="space-y-3 text-[15px]">
          <Ligne libelle="Employé">
            {employee.firstName} {employee.lastName}
          </Ligne>
          <Ligne libelle="Boutique">{employee.storeName ?? 'Aucune'}</Ligne>
          <Ligne libelle="Identifiant">
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{employee.email}</code>
          </Ligne>
          <Ligne libelle="Mot de passe initial">
            <code className="rounded bg-muted px-2 py-1 font-mono text-[15px] select-all">
              {motDePasseInitial}
            </code>
          </Ligne>
        </dl>

        <Button variant="secondary" onClick={onTermine}>
          J’ai noté, créer un autre employé
        </Button>
      </CardBody>
    </Card>
  );
}

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <dt className="w-44 shrink-0 text-fg-muted">{libelle}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Réexporté pour que la page serveur type sa liste sans importer le contrat deux fois. */
export type { EmployeeDto };
