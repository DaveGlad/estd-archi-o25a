'use server';

import { revalidatePath } from 'next/cache';
import type { CreateEmployeeInput, CreateEmployeeResult } from '@theetiptop-contest/shared';
import { createEmployee } from '@theetiptop-contest/api-client/server';

type Reponse =
  | { ok: true; resultat: CreateEmployeeResult }
  | { ok: false; message: string };

/**
 * Crée un employé depuis le formulaire du back-office.
 *
 * WHY A SERVER ACTION RATHER THAN A FETCH FROM THE BROWSER.
 *
 * The session cookie is `httpOnly`, so `createEmployee` only works where the server can
 * read it. Calling the API from the client would mean either loosening the cookie or
 * proxying the call -- and the second is what a server action already is, with the
 * credential never leaving the server.
 *
 * It also keeps the generated password off every network path a browser extension can
 * see: it travels API → Next.js server → rendered HTML, and never through a fetch the
 * page itself made.
 *
 * WHY THE ERROR IS RETURNED RATHER THAN THROWN.
 *
 * A thrown error in a server action reaches the client as an opaque digest, which the form
 * cannot turn into "this address is already taken". The two refusals the API names --
 * EMAIL_TAKEN and STORE_NOT_FOUND -- are things the administrator can act on, so they come
 * back as text.
 */
export async function creerEmploye(input: CreateEmployeeInput): Promise<Reponse> {
  try {
    const resultat = await createEmployee(input);
    // La liste affichée au-dessus du formulaire doit montrer le nouvel arrivant.
    revalidatePath('/admin/employes');
    return { ok: true, resultat };
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'La création a échoué. Réessayez.';
    return { ok: false, message };
  }
}
