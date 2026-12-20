import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  CreateEmployeeResult,
  EmployeeDto,
  ResetEmployeePasswordResult,
} from '@theetiptop-contest/shared';

import type { AuthenticatedUser } from '../../common/auth-context.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { CreateEmployeeDto } from './dto/create-employee.dto.js';
import { UpdateEmployeeDto } from './dto/update-employee.dto.js';
import { StaffService } from './staff.service.js';

/**
 * La gestion des employés, réservée à l'administrateur.
 *
 * `@Roles('ADMIN')` au niveau de la classe, et non `('ADMIN', 'EMPLOYEE')` comme sur
 * `EmployeeController` : un employé ne recrute pas. Il n'y a pas de hiérarchie implicite
 * entre les rôles dans ce projet -- voir `roles.guard.ts` -- donc chaque contrôleur
 * déclare exactement qui entre.
 */
@ApiTags('admin')
@ApiCookieAuth('better-auth.session_token')
@Roles('ADMIN')
@Controller('admin/employees')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @ApiOperation({
    summary: 'Les employés de boutique',
    description:
      'La liste sert au back-office à montrer qui existe déjà, et à éviter qu’un administrateur crée deux fois la même personne.',
  })
  list(): Promise<EmployeeDto[]> {
    return this.staff.list();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Créer un employé de boutique',
    description: [
      'Crée le compte et son identifiant de connexion, puis le rattache à une boutique.',
      '',
      '**Le mot de passe initial est renvoyé dans cette réponse, et nulle part ailleurs.** Aucun fournisseur de courriel n’est présent dans la pile, donc rien ne peut l’envoyer à l’intéressé : l’administrateur le lit à l’écran et le transmet. Un appel ultérieur ne le redonnera pas, Better Auth n’en conserve que le haché.',
      '',
      'Il est **généré** et non saisi : un humain qui choisit les mots de passe de son équipe écrit dix fois le même, et cette chaîne ouvre ensuite toutes les caisses.',
    ].join('\n'),
  })
  create(
    @Body() body: CreateEmployeeDto,
    @CurrentUser() admin: AuthenticatedUser
  ): Promise<CreateEmployeeResult> {
    return this.staff.create(body, admin.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Renommer un employé, changer son adresse ou sa boutique',
    description: [
      'Tous les champs sont facultatifs : le formulaire n’envoie que ce qui a changé.',
      '',
      'Changer l’adresse change **l’identifiant de connexion**, mais pas le mot de passe : Better Auth retrouve le compte par `(providerId, accountId)` où `accountId` est l’identifiant utilisateur, et le haché survit donc au changement.',
    ].join('\n'),
  })
  update(
    @Param('id') id: string,
    @Body() body: UpdateEmployeeDto,
    @CurrentUser() admin: AuthenticatedUser
  ): Promise<EmployeeDto> {
    return this.staff.update(id, body, admin.id);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Désactiver un employé',
    description: [
      'Le compte ne peut plus se connecter, et **ses sessions en cours sont coupées dans la même transaction**. Sans cela il resterait connecté jusqu’à leur expiration, sept jours ici, et pourrait continuer à remettre des lots pendant une semaine après avoir été banni.',
      '',
      'Le compte n’est **jamais supprimé** : chaque `PrizeRedemption` porte `issuedById` vers l’employé qui a remis le lot, et effacer la ligne rendrait un litige impossible à instruire.',
      '',
      'Un administrateur ne peut pas se désactiver lui-même.',
    ].join('\n'),
  })
  disable(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser
  ): Promise<EmployeeDto> {
    return this.staff.setDisabled(id, true, admin.id);
  }

  @Post(':id/enable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réactiver un employé',
    description: 'Lève la désactivation. Le mot de passe d’origine redevient valable.',
  })
  enable(@Param('id') id: string, @CurrentUser() admin: AuthenticatedUser): Promise<EmployeeDto> {
    return this.staff.setDisabled(id, false, admin.id);
  }

  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Réinitialiser le mot de passe d’un employé',
    description: [
      'Génère un nouveau mot de passe et le renvoie **une seule fois**. Aucun fournisseur de courriel n’existe dans la pile : l’administrateur le lit à l’écran et le transmet.',
      '',
      'Les sessions en cours tombent également. Reposer un mot de passe sert le plus souvent à reprendre la main sur un compte, et laisser vivre les sessions existantes viderait le geste de son sens.',
    ].join('\n'),
  })
  resetPassword(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser
  ): Promise<ResetEmployeePasswordResult> {
    return this.staff.resetPassword(id, admin.id);
  }
}
