import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { hashPassword } from 'better-auth/crypto';
import { randomBytes } from 'node:crypto';
import type {
  CreateEmployeeInput,
  CreateEmployeeResult,
  EmployeeDto,
  ResetEmployeePasswordResult,
  UpdateEmployeeInput,
} from '@theetiptop-contest/shared';

import { AuditService } from '../../common/audit/audit.service.js';
import {
  ConflictException,
  DomainException,
  NotFoundException,
} from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AUTH_INSTANCE, type AuthInstance } from '../auth/auth.config.js';

/**
 * Longueur du mot de passe genere, en octets d'entropie.
 *
 * 18 octets font 24 caracteres en base64url, soit 144 bits. Largement au-dessus de ce
 * qu'une attaque hors ligne menace, et encore dictable au telephone sans y passer la
 * journee -- ce qui compte, puisque c'est ainsi qu'il sera transmis.
 */
const OCTETS_MOT_DE_PASSE = 18;

/** Les champs qu'une requete Prisma doit ramener pour composer un `EmployeeDto`. */
const CHAMPS_EMPLOYE = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  storeId: true,
  createdAt: true,
  disabledAt: true,
  store: { select: { name: true } },
} as const;

type LigneEmploye = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  storeId: string | null;
  createdAt: Date;
  disabledAt: Date | null;
  store: { name: string } | null;
};

function versDto(row: LigneEmploye): EmployeeDto {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    storeId: row.storeId,
    storeName: row.store?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    disabledAt: row.disabledAt?.toISOString() ?? null,
  };
}

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(AUTH_INSTANCE) private readonly auth: AuthInstance
  ) {}

  /**
   * Les employes, les actifs d'abord puis les desactives, du plus recent au plus ancien.
   *
   * Les desactives restent dans la liste, et c'est volontaire : ils figurent dans les
   * remises de lots qu'ils ont emises, et un administrateur qui instruit un litige doit
   * pouvoir retrouver qui etait cette personne.
   */
  async list(): Promise<EmployeeDto[]> {
    const rows = await this.prisma.user.findMany({
      where: { role: 'EMPLOYEE' },
      orderBy: [{ disabledAt: 'asc' }, { createdAt: 'desc' }],
      select: CHAMPS_EMPLOYE,
    });

    return rows.map(versDto);
  }

  /**
   * Cree un employe et renvoie son mot de passe initial, une seule fois.
   *
   * WHY IT GOES THROUGH BETTER AUTH RATHER THAN WRITING THE ROWS.
   *
   * `signUpEmail` is the same call the public sign-up uses. It hashes with the library's
   * own parameters and writes the `credential` account with the exact shape Better Auth
   * looks up at sign-in -- `(providerId, accountId)` where `accountId` is the user id.
   * Writing those two rows by hand works until the library changes its hashing or its
   * lookup, and then every employee account fails to sign in at once, silently, on an
   * upgrade nobody connected to this file.
   *
   * WHY THE ROLE IS SET AFTERWARDS.
   *
   * `signUpEmail` creates a CUSTOMER: the role is not part of its input, deliberately, or
   * the public form could ask for one. The promotion to EMPLOYEE is a second statement,
   * guarded by `@Roles('ADMIN')` at the controller.
   */
  async create(input: CreateEmployeeInput, adminId: string): Promise<CreateEmployeeResult> {
    const email = input.email.trim().toLowerCase();
    const store = await this.boutiqueOuRefus(input.storeId);

    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      throw new ConflictException(
        'EMAIL_TAKEN',
        'Un compte utilise déjà cette adresse électronique.'
      );
    }

    const motDePasseInitial = this.genererMotDePasse();

    const reponse = (await this.auth.api.signUpEmail({
      body: {
        email,
        password: motDePasseInitial,
        name: `${input.firstName} ${input.lastName}`,
        firstName: input.firstName,
        lastName: input.lastName,
      },
      asResponse: true,
    })) as Response;

    if (!reponse.ok) {
      const detail = await reponse.text().catch(() => '');
      this.logger.warn(`Création d’employé refusée par Better Auth (${reponse.status}): ${detail}`);
      throw new DomainException(
        'SIGNUP_REFUSED',
        'La création du compte a été refusée.',
        HttpStatus.BAD_REQUEST
      );
    }

    const cree = await this.prisma.user.update({
      where: { email },
      data: { role: 'EMPLOYEE', storeId: store.id },
      select: CHAMPS_EMPLOYE,
    });

    // Le mot de passe n'entre JAMAIS dans le journal : on y consigne qui a cree qui, et
    // rien de ce qui permettrait de se connecter a sa place.
    await this.audit.record({
      userId: adminId,
      action: 'EMPLOYEE_CREATED',
      entity: 'User',
      entityId: cree.id,
      metadata: { email: cree.email, storeId: store.id, storeName: store.name },
    });

    return { employee: versDto(cree), motDePasseInitial };
  }

  /**
   * Renomme un employe, change son adresse ou sa boutique.
   *
   * L'adresse est l'identifiant de connexion : la changer change ce que la personne saisit
   * pour entrer. Better Auth retrouve le compte par `(providerId, accountId)` ou
   * `accountId` est l'identifiant utilisateur, donc le hache survit au changement et il n'y
   * a pas de mot de passe a reposer.
   *
   * `name` est recompose quand le prenom ou le nom bouge : Better Auth le lit dans son
   * schema de base, et le laisser diverger ferait afficher l'ancien nom par tout ce qui
   * passe par la bibliotheque plutot que par nos colonnes.
   */
  async update(id: string, input: UpdateEmployeeInput, adminId: string): Promise<EmployeeDto> {
    const actuel = await this.employeOuRefus(id);

    const email = input.email?.trim().toLowerCase();
    if (email && email !== actuel.email) {
      const pris = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (pris) {
        throw new ConflictException(
          'EMAIL_TAKEN',
          'Un compte utilise déjà cette adresse électronique.'
        );
      }
    }

    if (input.storeId) await this.boutiqueOuRefus(input.storeId);

    const firstName = input.firstName?.trim() || actuel.firstName;
    const lastName = input.lastName?.trim() || actuel.lastName;

    const modifie = await this.prisma.user.update({
      where: { id },
      data: {
        firstName,
        lastName,
        name: `${firstName} ${lastName}`,
        ...(email ? { email } : {}),
        ...(input.storeId ? { storeId: input.storeId } : {}),
      },
      select: CHAMPS_EMPLOYE,
    });

    await this.audit.record({
      userId: adminId,
      action: 'EMPLOYEE_UPDATED',
      entity: 'User',
      entityId: id,
      metadata: {
        avant: { email: actuel.email, firstName: actuel.firstName, lastName: actuel.lastName },
        apres: { email: modifie.email, firstName: modifie.firstName, lastName: modifie.lastName },
      },
    });

    return versDto(modifie);
  }

  /**
   * Desactive ou reactive un employe.
   *
   * LA DESACTIVATION COUPE LES SESSIONS, ET C'EST LE POINT QUI COMPTE.
   *
   * Poser la date sans toucher aux sessions laisserait la personne connectee jusqu'a leur
   * expiration, sept jours ici. Elle pourrait continuer a remettre des lots pendant une
   * semaine apres avoir ete bannie, et le tableau de bord afficherait son compte comme
   * desactive pendant ce temps-la. Les sessions sont donc supprimees dans la meme
   * transaction que la date.
   *
   * UN ADMINISTRATEUR NE SE DESACTIVE PAS LUI-MEME, et le garde est ici plutot que dans
   * l'interface : se retirer son propre acces est irreversible sans intervention en base,
   * et aucun bouton ne devrait pouvoir y mener par accident.
   */
  async setDisabled(id: string, desactive: boolean, adminId: string): Promise<EmployeeDto> {
    if (id === adminId) {
      throw new DomainException(
        'CANNOT_DISABLE_SELF',
        'Vous ne pouvez pas désactiver votre propre compte.',
        HttpStatus.BAD_REQUEST
      );
    }

    await this.employeOuRefus(id);

    const [modifie] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { disabledAt: desactive ? new Date() : null },
        select: CHAMPS_EMPLOYE,
      }),
      // Rien a supprimer lors d'une reactivation, mais la requete est inoffensive et la
      // garder symetrique evite une branche de plus.
      this.prisma.session.deleteMany({ where: { userId: id } }),
    ]);

    await this.audit.record({
      userId: adminId,
      action: desactive ? 'EMPLOYEE_DISABLED' : 'EMPLOYEE_ENABLED',
      entity: 'User',
      entityId: id,
      metadata: { email: modifie.email },
    });

    return versDto(modifie);
  }

  /**
   * Repose un mot de passe genere, a lire une seule fois.
   *
   * `hashPassword` de Better Auth, et non un hachage maison : c'est la fonction que la
   * bibliotheque utilise a la verification, et en choisir une autre produirait un compte
   * qui refuse silencieusement le mot de passe qu'on vient d'afficher.
   *
   * Les sessions tombent aussi. Reposer un mot de passe sert le plus souvent a reprendre
   * la main sur un compte, et laisser vivre les sessions existantes viderait le geste de
   * son sens.
   */
  async resetPassword(id: string, adminId: string): Promise<ResetEmployeePasswordResult> {
    const employe = await this.employeOuRefus(id);
    const motDePasseInitial = this.genererMotDePasse();
    const hache = await hashPassword(motDePasseInitial);

    await this.prisma.$transaction([
      this.prisma.account.updateMany({
        where: { userId: id, providerId: 'credential' },
        data: { password: hache },
      }),
      this.prisma.session.deleteMany({ where: { userId: id } }),
    ]);

    await this.audit.record({
      userId: adminId,
      action: 'EMPLOYEE_PASSWORD_RESET',
      entity: 'User',
      entityId: id,
      metadata: { email: employe.email },
    });

    return { motDePasseInitial };
  }

  /* ------------------------------------------------------------------ interne */

  private genererMotDePasse(): string {
    // base64url : pas de `+`, `/` ni `=`, donc rien qui se perde dans une URL, un fichier
    // de configuration ou une dictee telephonique.
    return randomBytes(OCTETS_MOT_DE_PASSE).toString('base64url');
  }

  /**
   * Charge un employe, ou refuse.
   *
   * Le role est verifie ici et pas seulement l'existence : sans ce controle, les routes
   * de cette ressource permettraient a un administrateur de renommer, desactiver ou
   * reposer le mot de passe de n'importe quel CLIENT en passant son identifiant.
   */
  private async employeOuRefus(id: string): Promise<LigneEmploye> {
    const employe = await this.prisma.user.findUnique({
      where: { id },
      select: { ...CHAMPS_EMPLOYE, role: true },
    });
    if (!employe) throw new NotFoundException('User', id);

    if (employe.role !== 'EMPLOYEE') {
      throw new DomainException(
        'NOT_AN_EMPLOYEE',
        'Ce compte n’est pas un compte employé.',
        HttpStatus.BAD_REQUEST
      );
    }

    return employe;
  }

  private async boutiqueOuRefus(storeId: string): Promise<{ id: string; name: string }> {
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { id: true, name: true },
    });

    if (!store) {
      throw new DomainException(
        'STORE_NOT_FOUND',
        'Cette boutique n’existe pas.',
        HttpStatus.BAD_REQUEST
      );
    }

    return store;
  }
}
