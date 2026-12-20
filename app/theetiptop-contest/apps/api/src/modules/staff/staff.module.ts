import { Module } from '@nestjs/common';

import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';

/**
 * La gestion des employés.
 *
 * Séparée du module `employee`, qui porte ce qu'un employé FAIT -- chercher un client,
 * remettre un lot. Celui-ci porte ce qu'on fait AUX employés, et il est réservé à
 * l'administrateur. Les mélanger mettrait les deux rôles dans un même contrôleur et la
 * première erreur de garde donnerait à un employé le droit d'en créer d'autres.
 *
 * `AuditModule`, `PrismaModule` et `AuthModule` sont globaux : rien à importer ici.
 */
@Module({
  controllers: [StaffController],
  providers: [StaffService],
})
export class StaffModule {}
