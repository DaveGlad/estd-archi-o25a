'use server';

import { revalidatePath } from 'next/cache';
import type {
  CreateEmployeeInput,
  CreateEmployeeResult,
  ResetEmployeePasswordResult,
  UpdateEmployeeInput,
} from '@theetiptop-contest/shared';
import {
  createEmployee,
  disableEmployee,
  enableEmployee,
  resetEmployeePassword,
  updateEmployee,
} from '@theetiptop-contest/api-client/server';

type Reponse<T> = { ok: true; resultat: T } | { ok: false; message: string };

/**
 * Les actions du cycle de vie d'un employé.
 *
 * WHY SERVER ACTIONS RATHER THAN FETCHES FROM THE BROWSER.
 *
 * The session cookie is `httpOnly`, so these calls only work where the server can read it.
 * Calling the API from the client would mean either loosening the cookie or proxying --
 * and a server action is already the proxy, with the credential never leaving the server.
 *
 * It also keeps the generated passwords off every network path a browser extension can
 * see: they travel API -> Next.js server -> rendered HTML, never through a fetch the page
 * itself made.
 *
 * WHY ERRORS ARE RETURNED AND NOT THROWN.
 *
 * A thrown error in a server action reaches the client as an opaque digest, which a form
 * cannot turn into "this address is already taken". The refusals the API names --
 * EMAIL_TAKEN, STORE_NOT_FOUND, NOT_AN_EMPLOYEE, CANNOT_DISABLE_SELF -- are all things an
 * administrator can act on, so they come back as text.
 */
async function essayer<T>(action: () => Promise<T>, parDefaut: string): Promise<Reponse<T>> {
  try {
    const resultat = await action();
    revalidatePath('/admin/employes');
    return { ok: true, resultat };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : parDefaut;
    return { ok: false, message };
  }
}

export async function creerEmploye(
  input: CreateEmployeeInput
): Promise<Reponse<CreateEmployeeResult>> {
  return essayer(() => createEmployee(input), 'La création a échoué. Réessayez.');
}

export async function modifierEmploye(
  id: string,
  input: UpdateEmployeeInput
): Promise<Reponse<unknown>> {
  return essayer(() => updateEmployee(id, input), 'La modification a échoué. Réessayez.');
}

export async function desactiverEmploye(id: string): Promise<Reponse<unknown>> {
  return essayer(() => disableEmployee(id), 'La désactivation a échoué. Réessayez.');
}

export async function reactiverEmploye(id: string): Promise<Reponse<unknown>> {
  return essayer(() => enableEmployee(id), 'La réactivation a échoué. Réessayez.');
}

export async function reinitialiserMotDePasse(
  id: string
): Promise<Reponse<ResetEmployeePasswordResult>> {
  return essayer(
    () => resetEmployeePassword(id),
    'La réinitialisation a échoué. Réessayez.'
  );
}
