import type { Metadata } from 'next';
import { Container } from '@theetiptop-contest/ui/container';
import { Card, CardBody, CardHeader, CardTitle } from '@theetiptop-contest/ui/card';
import { Table, Th } from '@theetiptop-contest/ui/table';
import { getStores, listEmployees } from '@theetiptop-contest/api-client/server';

import { EmployeeForm } from '../../../components/back-office/employee-form';
import { EmployeeRow } from '../../../components/back-office/employee-row';

export const metadata: Metadata = {
  title: 'Les employés',
  robots: { index: false, follow: false },
};

/**
 * Gestion des employés de boutique.
 *
 * Réservée à l'administrateur : `GET` et `POST /v1/admin/employees` portent
 * `@Roles('ADMIN')`, et il n'y a pas de hiérarchie implicite entre les rôles dans ce
 * projet. Un employé qui ouvrirait cette adresse recevrait 403 de l'API, et le serveur le
 * renvoie déjà vers son propre espace avant d'en arriver là.
 *
 * La liste existe pour une raison précise : sans elle, un administrateur recrée un compte
 * qui existe déjà, se heurte à EMAIL_TAKEN, et n'a aucun moyen de savoir à qui appartient
 * l'adresse en conflit.
 *
 * WHY THE WHOLE LIFECYCLE IS HERE AND NOT ONLY CREATION.
 *
 * A back office that can only create accounts leaves every later event to whoever has
 * database access: an employee leaves, a name was misspelt, a password was written on a
 * till receipt. Each of those ended up as an `UPDATE` typed by hand against production,
 * which is both unaudited and one `WHERE` clause away from hitting every row. The four
 * actions on each line cover them, and each one writes to the audit log.
 */
export default async function EmployesPage() {
  const [employees, stores] = await Promise.all([listEmployees(), getStores()]);

  const desactives = employees.filter((employee) => employee.disabledAt !== null).length;
  const actifs = employees.length - desactives;

  return (
    <Container className="py-10">
      <header className="mb-8">
        <h1 className="font-serif text-3xl">Les employés</h1>
        <p className="mt-2 text-fg-muted">
          Un employé accède à l’espace boutique : recherche d’un client, consultation de ses
          gains, remise d’un lot. Il n’a aucun accès à l’espace administrateur.
        </p>
      </header>

      {/* La liste passe pleine largeur et le formulaire au-dessus, parce que chaque ligne
          porte maintenant quatre commandes : dans une colonne a 50 %, elles se repliaient
          sur trois rangs et la ligne devenait plus haute que large. */}
      <div className="space-y-8">
        <div className="max-w-xl">
          <EmployeeForm stores={stores} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              {employees.length === 0
                ? 'Aucun employé'
                : `${actifs} en service${desactives > 0 ? `, ${desactives} désactivé${desactives > 1 ? 's' : ''}` : ''}`}
            </CardTitle>
          </CardHeader>
          <CardBody>
            {employees.length === 0 ? (
              <p className="text-fg-muted">
                Aucun compte employé n’existe encore. Le formulaire ci-dessus en crée un.
              </p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Nom</Th>
                    <Th>Adresse</Th>
                    <Th>Boutique</Th>
                    <Th>Statut</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <EmployeeRow key={employee.id} employee={employee} stores={stores} />
                  ))}
                </tbody>
              </Table>
            )}
          </CardBody>
        </Card>
      </div>
    </Container>
  );
}
