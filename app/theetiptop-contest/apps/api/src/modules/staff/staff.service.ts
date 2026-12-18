import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type {
  CreateEmployeeInput,
  CreateEmployeeResult,
  EmployeeDto,
} from '@theetiptop-contest/shared';

import { AuditService } from '../../common/audit/audit.service.js';
import { ConflictException, DomainException } from '../../common/exceptions/domain.exception.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AUTH_INSTANCE, type AuthInstance } from '../auth/auth.config.js';

/**
 * Longueur du mot de passe initial, en octets d'entropie.
 *
 * 18 octets font 24 caractères en base64url, soit 144 bits. Largement au-dessus de ce
 * qu'une attaque hors ligne menace, et encore dictable au téléphone sans y passer la
 * journée -- ce qui compte, puisque c'est ainsi qu'il sera transmis.
 */
const OCTETS_MOT_DE_PASSE = 18;

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(AUTH_INSTANCE) private readonly auth: AuthInstance
  ) {}

  /** Les employés, le plus récent d'abord. */
  async list(): Promise<EmployeeDto[]> {
    const rows = await this.prisma.user.findMany({
      where: { role: 'EMPLOYEE', anonymizedAt: null },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        storeId: true,
        store: { select: { name: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      firstName: row.firstName,
      lastName: row.lastName,
      storeId: row.storeId,
      storeName: row.store?.name ?? null,
      // `createdAt` n'existe pas sur User : l'identifiant cuid porte déjà l'ordre de
      // création, et c'est lui qui trie la liste. Exposer une date inventée serait pire
      // que de ne pas en exposer.
      createdAt: '',
    }));
  }

  /**
   * Crée un employé et renvoie son mot de passe initial, une seule fois.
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

    const store = await this.prisma.store.findUnique({
      where: { id: input.storeId },
      select: { id: true, name: true },
    });

    if (!store) {
      throw new DomainException(
        'STORE_NOT_FOUND',
        'Cette boutique n’existe pas.',
        HttpStatus.BAD_REQUEST
      );
    }

    const existing = await this.prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      throw new ConflictException(
        'EMAIL_TAKEN',
        'Un compte utilise déjà cette adresse électronique.'
      );
    }

    // base64url : pas de `+`, `/` ni `=`, donc rien qui se perde dans une URL, un fichier
    // de configuration ou une dictée téléphonique.
    const motDePasseInitial = randomBytes(OCTETS_MOT_DE_PASSE).toString('base64url');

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
      select: { id: true, email: true, firstName: true, lastName: true, storeId: true },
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

    return {
      employee: {
        id: cree.id,
        email: cree.email,
        firstName: cree.firstName,
        lastName: cree.lastName,
        storeId: cree.storeId,
        storeName: store.name,
        createdAt: '',
      },
      motDePasseInitial,
    };
  }
}
