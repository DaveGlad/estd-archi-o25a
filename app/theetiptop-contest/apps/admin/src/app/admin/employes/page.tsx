import type { Metadata } from 'next';
import { Container } from '@theetiptop-contest/ui/container';
import { Card, CardBody, CardHeader, CardTitle } from '@theetiptop-contest/ui/card';
import { Table, Td, Th } from '@theetiptop-contest/ui/table';
import { getStores, listEmployees } from '@theetiptop-contest/api-client/server';

import { EmployeeForm } from '../../../components/back-office/employee-form';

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
 */
export default async function EmployesPage() {
  const [employees, stores] = await Promise.all([listEmployees(), getStores()]);

  return (
    <Container className="py-10">
      <header className="mb-8">
        <h1 className="font-serif text-3xl">Les employés</h1>
        <p className="mt-2 text-fg-muted">
          Un employé accède à l’espace boutique : recherche d’un client, consultation de ses
          gains, remise d’un lot. Il n’a aucun accès à l’espace administrateur.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-start">
        <EmployeeForm stores={stores} />

        <Card>
          <CardHeader>
            <CardTitle>
              {employees.length === 0
                ? 'Aucun employé'
                : `${employees.length} employé${employees.length > 1 ? 's' : ''}`}
            </CardTitle>
          </CardHeader>
          <CardBody>
            {employees.length === 0 ? (
              <p className="text-fg-muted">
                Aucun compte employé n’existe encore. Le formulaire ci-contre en crée un.
              </p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Nom</Th>
                    <Th>Adresse</Th>
                    <Th>Boutique</Th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <tr key={employee.id}>
                      <Td>
                        {employee.firstName} {employee.lastName}
                      </Td>
                      <Td>{employee.email}</Td>
                      {/* « Aucune » plutot qu'un cadratin : un mot se lit a voix haute
                          par un lecteur d'ecran, un tiret long ne se lit pas. */}
                      <Td>{employee.storeName ?? 'Aucune'}</Td>
                    </tr>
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
